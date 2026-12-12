import React, { useMemo, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { Building2, CheckCircle2, ChevronLeft, ChevronRight, Home, Layers, Lock } from 'lucide-react';
import { StepTransition } from './MotionPrimitives.tsx';
import { GHAIMA_EASE } from '../lib/motion.ts';

export interface SelectorCategory {
  id: number;
  categoryCode: string;
  nameAr: string;
  nameEn?: string;
  totalBuildings?: number;
  apartmentsPerFloor?: number;
  totalFloorsMin?: number;
  totalFloorsMax?: number;
  actualBuildingsCount?: number;
  actualApartmentsCount?: number;
  maxFloors?: number;
}

export interface SelectorBuilding {
  id: number;
  categoryId: number;
  buildingCode: string;
  totalFloors: number;
  totalApartments: number;
}

export interface SelectorApartment {
  id: number;
  floorNumber: number;
  apartmentNumber: string;
  unitSequence?: number;
  isOccupied?: boolean;
}

interface VisualLocationSelectorProps {
  complex?: { nameAr?: string; nameEn?: string; city?: string } | null;
  stats?: {
    categoriesCount: number;
    buildingsCount: number;
    totalFloorsCount: number;
    apartmentsCount: number;
  } | null;
  categories: SelectorCategory[];
  buildings: SelectorBuilding[];
  floors: Array<{ floorNumber: number }>;
  apartments: SelectorApartment[];
  apartmentsLoading?: boolean;
  selectedCategoryId: number | '';
  selectedBuildingId: number | '';
  selectedFloor: number | '';
  selectedApartmentId: number | '';
  onSelectCategory: (categoryId: number | '') => void;
  onSelectBuilding: (buildingId: number | '') => void;
  onSelectFloor: (floor: number | '') => void;
  onSelectApartment: (apartmentId: number | '') => void;
  lockedAddress?: {
    buildingCode: string;
    floorNumber: number;
    apartmentNumber: string;
    residencyType?: string;
  } | null;
  locale: 'ar' | 'en';
  t: (ar: string, en: string) => string;
}

function TowerSvg({ floors, active }: { floors: number; active: boolean }) {
  const levels = Math.min(9, Math.max(3, Math.round(floors / 3) + 2));
  return (
    <svg
      viewBox="0 0 48 64"
      className={`h-14 w-11 shrink-0 ${active ? 'text-blue-600' : 'text-slate-400'}`}
      fill="none"
      aria-hidden="true"
    >
      <rect
        x="8"
        y={60 - levels * 5.5}
        width="32"
        height={levels * 5.5}
        rx="3"
        className={active ? 'fill-blue-50 stroke-blue-600' : 'fill-slate-50 stroke-slate-300'}
        strokeWidth="1.8"
      />
      {Array.from({ length: levels }).map((_, idx) => {
        const y = 60 - (idx + 1) * 5.5 + 1.8;
        return (
          <g key={idx}>
            <rect
              x="13"
              y={y}
              width="6"
              height="2.4"
              rx="0.6"
              className={active ? 'fill-blue-500' : 'fill-slate-300'}
            />
            <rect
              x="22"
              y={y}
              width="6"
              height="2.4"
              rx="0.6"
              className={active ? 'fill-blue-400' : 'fill-slate-300'}
            />
            <rect
              x="31"
              y={y}
              width="4"
              height="2.4"
              rx="0.6"
              className={active ? 'fill-blue-300' : 'fill-slate-200'}
            />
          </g>
        );
      })}
      <line x1="4" y1="60" x2="44" y2="60" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

export const VisualLocationSelector: React.FC<VisualLocationSelectorProps> = ({
  complex,
  stats,
  categories,
  buildings,
  floors,
  apartments,
  apartmentsLoading = false,
  selectedCategoryId,
  selectedBuildingId,
  selectedFloor,
  selectedApartmentId,
  onSelectCategory,
  onSelectBuilding,
  onSelectFloor,
  onSelectApartment,
  lockedAddress,
  locale,
  t,
}) => {
  const shouldReduce = useReducedMotion();
  const [buildingSearch, setBuildingSearch] = useState('');
  const ChevronDir = locale === 'ar' ? ChevronLeft : ChevronRight;

  const selectedCategory = useMemo(
    () => categories.find((c) => c.id === selectedCategoryId) ?? null,
    [categories, selectedCategoryId],
  );
  const selectedBuilding = useMemo(
    () => buildings.find((b) => b.id === selectedBuildingId) ?? null,
    [buildings, selectedBuildingId],
  );
  const selectedApartment = useMemo(
    () => apartments.find((a) => a.id === selectedApartmentId) ?? null,
    [apartments, selectedApartmentId],
  );

  const activeVisualStage: 1 | 2 | 3 = !selectedCategoryId
    ? 1
    : !selectedBuildingId
      ? 2
      : 3;

  const buildingsInCat = useMemo(() => {
    const filtered = selectedCategoryId
      ? buildings.filter((b) => b.categoryId === selectedCategoryId)
      : buildings;
    const q = buildingSearch.trim().toLowerCase();
    if (!q) return filtered;
    return filtered.filter((b) => b.buildingCode.toLowerCase().includes(q));
  }, [buildings, selectedCategoryId, buildingSearch]);

  const floorUnitsMap = useMemo(() => {
    const map = new Map<number, SelectorApartment[]>();
    for (const apt of apartments) {
      const list = map.get(apt.floorNumber) ?? [];
      list.push(apt);
      map.set(apt.floorNumber, list);
    }
    return map;
  }, [apartments]);

  const sortedFloors = useMemo(() => {
    return [...floors].sort((a, b) => b.floorNumber - a.floorNumber);
  }, [floors]);

  const currentFloorApts = useMemo(() => {
    if (!selectedFloor) return [];
    return (floorUnitsMap.get(Number(selectedFloor)) ?? []).sort(
      (a, b) => (a.unitSequence ?? 0) - (b.unitSequence ?? 0),
    );
  }, [floorUnitsMap, selectedFloor]);

  if (lockedAddress) {
    return (
      <div className="rounded-2xl border border-blue-200 bg-gradient-to-br from-blue-50/90 to-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-blue-200 bg-white text-blue-700">
              <Building2 className="h-6 w-6" />
            </div>
            <div>
              <div className="flex items-center gap-2 text-xs font-semibold text-blue-800">
                <Lock className="h-3.5 w-3.5" />
                <span>{t('شقتك المسجلة والموثقة في مجمع دار السلام', 'Verified Registered Dar Al-Salam Unit')}</span>
              </div>
              <p className="mt-1 text-base font-bold text-slate-950 tabular-nums">
                {t(
                  `بناية ${lockedAddress.buildingCode} · الطابق ${lockedAddress.floorNumber} · شقة ${lockedAddress.apartmentNumber}`,
                  `Building ${lockedAddress.buildingCode} · Floor ${lockedAddress.floorNumber} · Apt ${lockedAddress.apartmentNumber}`,
                )}
              </p>
            </div>
          </div>
          <span className="text-xs font-medium text-slate-500">
            {lockedAddress.residencyType === 'owner' ? t('مالك الشقة', 'Owner') : t('مستأجر', 'Tenant')}
          </span>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Complex Overview Card + Clickable Hierarchy Breadcrumb */}
      <div className="rounded-2xl border border-slate-200 bg-slate-50/75 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-blue-700">
              {complex?.nameAr || t('مجمع دار السلام السكني — بغداد', 'Dar Al-Salam Residential Complex')}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
              {stats
                ? t(
                    `${stats.categoriesCount} فئات · ${stats.buildingsCount} بناية · ${new Intl.NumberFormat('en-US').format(stats.apartmentsCount)} شقة مرقمة`,
                    `${stats.categoriesCount} Categories · ${stats.buildingsCount} Buildings · ${new Intl.NumberFormat('en-US').format(stats.apartmentsCount)} Units`,
                  )
                : t('اختر الفئة ثم البناية والطابق والشقة بصرياً', 'Select Category, Building, Floor & Apartment visually')}
            </p>
          </div>

          {selectedApartment && selectedBuilding && (
            <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-900 tabular-nums">
              <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
              <span>
                {t(
                  `بناية ${selectedBuilding.buildingCode} · طابق ${selectedFloor} · شقة ${selectedApartment.apartmentNumber}`,
                  `Bldg ${selectedBuilding.buildingCode} · Fl ${selectedFloor} · Apt ${selectedApartment.apartmentNumber}`,
                )}
              </span>
            </div>
          )}
        </div>

        {/* Clickable 5-step breadcrumb */}
        <nav
          aria-label={t('مسار اختيار الشقة', 'Location Hierarchy Trail')}
          className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-slate-200/80 pt-3 text-xs"
        >
          <button
            type="button"
            onClick={() => {
              onSelectCategory('');
              onSelectBuilding('');
              onSelectFloor('');
              onSelectApartment('');
            }}
            className={`rounded-lg px-2 py-1 font-semibold transition-colors ${
              !selectedCategoryId
                ? 'bg-blue-600 text-white'
                : 'text-slate-700 hover:bg-slate-200/70'
            }`}
          >
            {t('المجمع (A–E)', 'Complex')}
          </button>

          {selectedCategory && (
            <>
              <ChevronDir className="h-3.5 w-3.5 text-slate-400" />
              <button
                type="button"
                onClick={() => {
                  onSelectBuilding('');
                  onSelectFloor('');
                  onSelectApartment('');
                }}
                className={`rounded-lg px-2 py-1 font-semibold transition-colors ${
                  selectedCategoryId && !selectedBuildingId
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-700 hover:bg-slate-200/70'
                }`}
              >
                {selectedCategory.nameAr}
              </button>
            </>
          )}

          {selectedBuilding && (
            <>
              <ChevronDir className="h-3.5 w-3.5 text-slate-400" />
              <button
                type="button"
                onClick={() => {
                  onSelectFloor('');
                  onSelectApartment('');
                }}
                className={`rounded-lg px-2 py-1 font-mono font-bold transition-colors ${
                  selectedBuildingId && !selectedFloor
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-700 hover:bg-slate-200/70'
                }`}
              >
                {selectedBuilding.buildingCode}
              </button>
            </>
          )}

          {selectedFloor !== '' && (
            <>
              <ChevronDir className="h-3.5 w-3.5 text-slate-400" />
              <span className="rounded-lg bg-slate-200/80 px-2 py-1 font-semibold text-slate-800 tabular-nums">
                {t(`طابق ${selectedFloor}`, `Floor ${selectedFloor}`)}
              </span>
            </>
          )}

          {selectedApartment && (
            <>
              <ChevronDir className="h-3.5 w-3.5 text-slate-400" />
              <span className="rounded-lg bg-emerald-600 px-2 py-1 font-mono font-bold text-white tabular-nums">
                {t(`شقة ${selectedApartment.apartmentNumber}`, `Apt ${selectedApartment.apartmentNumber}`)}
              </span>
            </>
          )}
        </nav>
      </div>

      {/* Animated Stage Content */}
      <StepTransition stepKey={`${activeVisualStage}-${selectedCategoryId || 'root'}-${selectedBuildingId || 'none'}`}>
        {/* STAGE 1: 5 Categories Visual Cards */}
        {activeVisualStage === 1 && (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {categories.map((cat) => {
              const bldgCount = cat.actualBuildingsCount ?? cat.totalBuildings ?? 0;
              const aptCount = cat.actualApartmentsCount ?? 0;
              const floorsLabel =
                cat.maxFloors && cat.totalFloorsMin && cat.totalFloorsMin !== cat.maxFloors
                  ? `${cat.totalFloorsMin}–${cat.maxFloors}`
                  : `${cat.maxFloors ?? cat.totalFloorsMax ?? ''}`;

              return (
                <motion.button
                  key={cat.id}
                  type="button"
                  whileTap={shouldReduce ? undefined : { scale: 0.985 }}
                  transition={{ duration: 0.14, ease: GHAIMA_EASE }}
                  onClick={() => {
                    onSelectCategory(cat.id);
                    onSelectBuilding('');
                    onSelectFloor('');
                    onSelectApartment('');
                  }}
                  className="group flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 text-start transition-colors hover:border-blue-500 hover:bg-blue-50/35"
                >
                  <div className="min-w-0">
                    <span className="font-mono text-xs font-bold text-blue-700">
                      {t(`الفئة ${cat.categoryCode}`, `Category ${cat.categoryCode}`)}
                    </span>
                    <p className="mt-1 text-sm font-bold text-slate-950 truncate">{cat.nameAr}</p>
                    <p className="mt-1.5 text-[11px] text-slate-500 tabular-nums">
                      {bldgCount} {t('بناية', 'bldgs')} · {floorsLabel} {t('طابق', 'fl')} ·{' '}
                      {new Intl.NumberFormat('en-US').format(aptCount)} {t('شقة', 'units')}
                    </p>
                  </div>
                  <TowerSvg floors={cat.maxFloors ?? cat.totalFloorsMax ?? 12} active={false} />
                </motion.button>
              );
            })}
          </div>
        )}

        {/* STAGE 2: Category Buildings Architectural Grid */}
        {activeVisualStage === 2 && (
          <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-950">
                  {selectedCategory?.nameAr} — {t('اختر البناية', 'Select Building')}
                </h3>
                <p className="text-[11px] text-slate-500">
                  {t(
                    `عرض ${buildingsInCat.length} بناية مسجلة في هذه الفئة`,
                    `Showing ${buildingsInCat.length} verified buildings`,
                  )}
                </p>
              </div>
              <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
                <input
                  value={buildingSearch}
                  onChange={(e) => setBuildingSearch(e.target.value)}
                  placeholder={t('بحث برمز البناية (مثل A1 أو E4)...', 'Search code (e.g. A1, E4)...')}
                  className="min-h-[44px] flex-1 rounded-xl border border-slate-200 px-3 text-base sm:min-h-[38px] sm:w-44 sm:flex-none sm:text-xs focus:border-blue-600 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => {
                    setBuildingSearch('');
                    onSelectCategory('');
                  }}
                  className="min-h-[44px] rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 sm:min-h-[38px]"
                >
                  {t('تغيير الفئة', 'All Categories')}
                </button>
              </div>
            </div>

            {buildingsInCat.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-6 text-center text-xs text-slate-500">
                {t('لا توجد بناية مطابقة للرمز المدخل.', 'No building matches that code.')}
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
                {buildingsInCat.map((b) => (
                  <motion.button
                    key={b.id}
                    type="button"
                    whileTap={shouldReduce ? undefined : { scale: 0.98 }}
                    onClick={() => {
                      onSelectBuilding(b.id);
                      onSelectFloor('');
                      onSelectApartment('');
                    }}
                    className="flex min-h-[112px] flex-col items-center justify-center rounded-2xl border border-slate-200 bg-slate-50/60 p-3.5 text-center transition-colors hover:border-blue-600 hover:bg-blue-50/40"
                  >
                    <TowerSvg floors={b.totalFloors} active={false} />
                    <p className="mt-2 font-mono text-base font-bold text-slate-950">{b.buildingCode}</p>
                    <p className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
                      {b.totalFloors} {t('طابق', 'floors')} · {b.totalApartments} {t('شقة', 'units')}
                    </p>
                  </motion.button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* STAGE 3: Interactive Vertical Building Elevation (Floors) + Floor Apartment Grid */}
        {activeVisualStage === 3 && selectedBuilding && (
          <div className="grid grid-cols-1 gap-4 rounded-2xl border border-slate-200 bg-white p-4 lg:grid-cols-12">
            {/* Tower Vertical Floors Selector */}
            <div className="lg:col-span-5 space-y-3 border-b border-slate-100 pb-4 lg:border-b-0 lg:border-e lg:pe-4 lg:pb-0">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Layers className="h-4 w-4 text-blue-600" />
                  <h3 className="text-sm font-bold text-slate-950">
                    {t(`بناية ${selectedBuilding.buildingCode} — الطوابق`, `Bldg ${selectedBuilding.buildingCode} Floors`)}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onSelectBuilding('');
                    onSelectFloor('');
                    onSelectApartment('');
                  }}
                  className="min-h-[36px] px-2 text-xs font-semibold text-blue-700 hover:underline"
                >
                  {t('تغيير البناية', 'Change Bldg')}
                </button>
              </div>

              <p className="text-[11px] text-slate-500 tabular-nums">
                {t(
                  `مخطط البناية (${selectedBuilding.totalFloors} طوابق من الأعلى إلى الأسفل):`,
                  `Tower elevation (${selectedBuilding.totalFloors} floors top-to-bottom):`,
                )}
              </p>

              {apartmentsLoading ? (
                <div className="space-y-1.5">
                  {[1, 2, 3, 4, 5].map((i) => (
                    <div key={i} className="h-8 animate-pulse rounded-lg bg-slate-100" />
                  ))}
                </div>
              ) : (
                <div className="max-h-72 space-y-2 overflow-y-auto pe-1">
                  {sortedFloors.map((f) => {
                    const isFloorSelected = Number(selectedFloor) === f.floorNumber;
                    const countOnFloor = floorUnitsMap.get(f.floorNumber)?.length ?? 0;
                    return (
                      <button
                        key={f.floorNumber}
                        type="button"
                        onClick={() => {
                          onSelectFloor(f.floorNumber);
                          onSelectApartment('');
                        }}
                        className={`flex min-h-[44px] w-full items-center justify-between rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors ${
                          isFloorSelected
                            ? 'border-blue-600 bg-blue-600 text-white'
                            : 'border-slate-200 bg-slate-50/80 text-slate-800 hover:border-blue-400 hover:bg-blue-50/40'
                        }`}
                      >
                        <span className="tabular-nums">
                          {t(`الطابق ${f.floorNumber}`, `Floor ${f.floorNumber}`)}
                        </span>
                        <span
                          className={`font-mono text-[11px] tabular-nums ${
                            isFloorSelected ? 'text-blue-100' : 'text-slate-500'
                          }`}
                        >
                          {countOnFloor} {t('شقق', 'units')}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Floor Apartment Selector Grid (Strictly non-PII) */}
            <div className="lg:col-span-7 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Home className="h-4 w-4 text-blue-600" />
                  <h3 className="text-sm font-bold text-slate-950">
                    {selectedFloor !== ''
                      ? t(`شقق الطابق ${selectedFloor}`, `Floor ${selectedFloor} Apartments`)
                      : t('اختر الطابق لعرض الشقق', 'Pick a Floor First')}
                  </h3>
                </div>
                {currentFloorApts.length > 0 && (
                  <span className="text-[11px] font-medium text-slate-500 tabular-nums">
                    {currentFloorApts.length} {t('شقة في هذا الطابق', 'units on floor')}
                  </span>
                )}
              </div>

              {selectedFloor === '' ? (
                <div className="flex min-h-48 flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/50 p-6 text-center">
                  <Building2 className="h-8 w-8 text-slate-300" />
                  <p className="mt-2 text-xs font-medium text-slate-500">
                    {t(
                      'اضغط على رقم الطابق من مخطط البناية الجانبي لعرض الشقق المتوفرة.',
                      'Click any floor in the building diagram to see its apartment units.',
                    )}
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                  {currentFloorApts.map((apt) => {
                    const active = Number(selectedApartmentId) === apt.id;
                    return (
                      <motion.button
                        key={apt.id}
                        type="button"
                        whileTap={shouldReduce ? undefined : { scale: 0.97 }}
                        onClick={() => onSelectApartment(apt.id)}
                        className={`flex min-h-[60px] flex-col items-start justify-center rounded-xl border p-3 text-start transition-colors ${
                          active
                            ? 'border-blue-600 bg-blue-50 ring-1 ring-blue-600'
                            : 'border-slate-200 bg-white hover:border-blue-400 hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex w-full items-center justify-between">
                          <span className="font-mono text-sm font-bold text-slate-950 tabular-nums">
                            {apt.apartmentNumber}
                          </span>
                          {active && <CheckCircle2 className="h-4 w-4 text-blue-600" />}
                        </div>
                        <span className="mt-1 text-[10px] text-slate-500">
                          {apt.isOccupied
                            ? t('وحدة مأهولة', 'Occupied unit')
                            : t('وحدة مرقمة', 'Indexed unit')}
                        </span>
                      </motion.button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </StepTransition>
    </div>
  );
};
