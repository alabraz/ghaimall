import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Building2, Edit3, KeyRound, MessageCircle, Printer, Search, UserCheck, X } from 'lucide-react';
import { BrandMark } from '../../components/BrandMark.tsx';
import { PageTransition } from '../../components/MotionPrimitives.tsx';
import { apiRequest } from '../../lib/apiClient.ts';
import { useI18n } from '../../lib/i18n.tsx';
import { useSiteSettings } from '../../lib/siteSettingsContext.tsx';
import { buildResidentCredentialsWhatsAppMessage } from '../../utils/domainRules.ts';

interface ExplorerPayload {
  complex: { nameAr: string; nameEn: string; city: string; district: string };
  categories: Array<{
    id: number;
    categoryCode: string;
    nameAr: string;
    floorsCount: number;
    apartmentsPerFloor: number;
    buildingsCount: number;
  }>;
  buildings: Array<{
    id: number;
    categoryCode: string;
    buildingCode: string;
    totalFloors: number;
    apartmentsPerFloor: number;
    totalApartments: number;
  }>;
  stats: {
    totalCategories: number;
    totalBuildings: number;
    totalApartments: number;
    occupiedApartments: number;
  };
}

interface ResidentLinkItem {
  addressId: string;
  apartmentId: number;
  residencyType: string;
  customerId: string;
  profileId: string | null;
  customerCode: string;
  fullName: string;
  email: string | null;
  primaryPhone: string;
}

interface BuildingDetailsPayload {
  building: { id: number; buildingCode: string; totalFloors: number; totalApartments: number };
  floors: Array<{ id: number; floorNumber: number }>;
  apartments: Array<{
    id: number;
    floorNumber: number;
    unitSequence: number;
    apartmentNumber: string;
    occupancyStatus: string;
  }>;
  residentLinks: ResidentLinkItem[];
}

export const AdminBuildingsPage: React.FC = () => {
  const { t } = useI18n();
  const { siteConfig } = useSiteSettings();
  const qc = useQueryClient();
  const [selectedCategory, setSelectedCategory] = useState<string>('');
  const [searchQ, setSearchQ] = useState('');
  const [selectedBuildingId, setSelectedBuildingId] = useState<number | null>(null);
  const [linkingAptId, setLinkingAptId] = useState<number | null>(null);
  const [modalMode, setModalMode] = useState<'create_account' | 'edit_account' | 'link_existing'>('create_account');
  const [modalError, setModalError] = useState<string | null>(null);
  const [modalSuccess, setModalSuccess] = useState<string | null>(null);

  // Remembers plaintext passwords provisioned or reset during this session for credential card / WhatsApp share
  const [sessionPasswords, setSessionPasswords] = useState<Record<string, string>>({});
  const [printCardData, setPrintCardData] = useState<{
    fullName: string;
    email: string;
    phone: string;
    password?: string;
    buildingCode: string;
    floorNumber: number;
    apartmentNumber: string;
    residencyType: string;
  } | null>(null);

  const [aptAccountForm, setAptAccountForm] = useState({
    fullName: '',
    email: '',
    password: '',
    phone: '+964770',
    residencyType: 'tenant' as 'owner' | 'tenant',
  });

  const [editAccountForm, setEditAccountForm] = useState({
    fullName: '',
    email: '',
    phone: '+964770',
    residencyType: 'tenant' as 'owner' | 'tenant',
    newPassword: '',
  });

  const [linkCustomerId, setLinkCustomerId] = useState('');
  const [linkType, setLinkType] = useState<'owner' | 'tenant'>('tenant');

  const { data: explorer } = useQuery<ExplorerPayload>({
    queryKey: ['admin-buildings-explorer', selectedCategory, searchQ],
    queryFn: () => {
      const qs = new URLSearchParams();
      if (selectedCategory) qs.set('category', selectedCategory);
      if (searchQ) qs.set('q', searchQ);
      return apiRequest<ExplorerPayload>(`/api/admin/buildings/explorer?${qs.toString()}`, {
        requireAuthToken: true,
      });
    },
  });

  const { data: details, isLoading: loadingDetails } = useQuery<BuildingDetailsPayload>({
    queryKey: ['admin-building-details', selectedBuildingId],
    enabled: Boolean(selectedBuildingId),
    queryFn: () =>
      apiRequest<BuildingDetailsPayload>(`/api/admin/buildings/${selectedBuildingId}/details`, {
        requireAuthToken: true,
      }),
  });

  const { data: customersList } = useQuery<{
    customers: Array<{ id: string; fullName: string; primaryPhone: string; customerCode: string }>;
  }>({
    queryKey: ['admin-customers-mini'],
    enabled: Boolean(linkingAptId) && modalMode === 'link_existing',
    queryFn: () => apiRequest('/api/admin/customers', { requireAuthToken: true }),
  });

  const createAptAccountMutation = useMutation({
    mutationFn: () =>
      apiRequest('/api/admin/buildings/apartment-account', {
        method: 'POST',
        requireAuthToken: true,
        body: JSON.stringify({
          apartmentId: linkingAptId,
          fullName: aptAccountForm.fullName.trim(),
          email: aptAccountForm.email.trim(),
          password: aptAccountForm.password,
          phone: aptAccountForm.phone.trim(),
          residencyType: aptAccountForm.residencyType,
        }),
      }),
    onSuccess: () => {
      setSessionPasswords((prev) => ({
        ...prev,
        [aptAccountForm.email.trim().toLowerCase()]: aptAccountForm.password,
      }));
      setModalError(null);
      setModalSuccess(
        t(
          `تم إنشاء الإيميل الرسمي (${aptAccountForm.email}) وكلمة المرور وربطه بالشقة بنجاح. يمكنك الآن طباعة البطاقة أو إرسالها واتساب.`,
          `Account ${aptAccountForm.email} created and linked to apartment.`,
        ),
      );
      setEditAccountForm({
        fullName: aptAccountForm.fullName.trim(),
        email: aptAccountForm.email.trim(),
        phone: aptAccountForm.phone.trim(),
        residencyType: aptAccountForm.residencyType,
        newPassword: '',
      });
      setModalMode('edit_account');
      setAptAccountForm({ fullName: '', email: '', password: '', phone: '+964770', residencyType: 'tenant' });
      void qc.invalidateQueries({ queryKey: ['admin-building-details', selectedBuildingId] });
      void qc.invalidateQueries({ queryKey: ['admin-buildings-explorer'] });
      void qc.invalidateQueries({ queryKey: ['admin-users'] });
    },
    onError: (err: unknown) => {
      setModalError(err instanceof Error ? err.message : t('تعذر إنشاء حساب الشقة', 'Failed to create account'));
    },
  });

  const editAptAccountMutation = useMutation({
    mutationFn: (profileId: string) =>
      apiRequest(`/api/admin/buildings/apartment-account/${profileId}`, {
        method: 'PATCH',
        requireAuthToken: true,
        body: JSON.stringify({
          fullName: editAccountForm.fullName.trim(),
          email: editAccountForm.email.trim(),
          phone: editAccountForm.phone.trim(),
          residencyType: editAccountForm.residencyType,
          apartmentId: linkingAptId,
          newPassword: editAccountForm.newPassword || '',
        }),
      }),
    onSuccess: () => {
      if (editAccountForm.newPassword.length >= 6) {
        setSessionPasswords((prev) => ({
          ...prev,
          [editAccountForm.email.trim().toLowerCase()]: editAccountForm.newPassword,
        }));
      }
      setModalError(null);
      setModalSuccess(
        t(
          `تم تحديث بيانات حساب (${editAccountForm.email}) بنجاح`,
          `Updated account ${editAccountForm.email}`,
        ),
      );
      setEditAccountForm((p) => ({ ...p, newPassword: '' }));
      void qc.invalidateQueries({ queryKey: ['admin-building-details', selectedBuildingId] });
      void qc.invalidateQueries({ queryKey: ['admin-users'] });
    },
    onError: (err: unknown) => {
      setModalError(err instanceof Error ? err.message : t('تعذر تعديل حساب الشقة', 'Update failed'));
    },
  });

  const linkMutation = useMutation({
    mutationFn: () =>
      apiRequest('/api/admin/buildings/link-resident', {
        method: 'POST',
        requireAuthToken: true,
        body: JSON.stringify({
          customerId: linkCustomerId,
          apartmentId: linkingAptId,
          residencyType: linkType,
        }),
      }),
    onSuccess: () => {
      setModalError(null);
      setLinkingAptId(null);
      setLinkCustomerId('');
      void qc.invalidateQueries({ queryKey: ['admin-building-details', selectedBuildingId] });
      void qc.invalidateQueries({ queryKey: ['admin-buildings-explorer'] });
    },
    onError: (err: unknown) => {
      setModalError(err instanceof Error ? err.message : t('تعذر ربط العميل بالشقة', 'Link failed'));
    },
  });

  const selectedApt = details?.apartments.find((a) => a.id === linkingAptId) ?? null;
  const selectedAptResident = details?.residentLinks.find((l) => l.apartmentId === linkingAptId) ?? null;

  const openApartmentModal = (aptId: number) => {
    setModalError(null);
    const resident = details?.residentLinks.find((l) => l.apartmentId === aptId) ?? null;
    if (resident && resident.profileId) {
      setModalMode('edit_account');
      setEditAccountForm({
        fullName: resident.fullName,
        email: resident.email || '',
        phone: resident.primaryPhone,
        residencyType: resident.residencyType === 'owner' ? 'owner' : 'tenant',
        newPassword: '',
      });
    } else {
      setModalMode('create_account');
    }
    setLinkingAptId(aptId);
  };

  const getActiveWaLink = () => {
    if (!selectedAptResident || !selectedApt || !details) return '#';
    const cleanPhone = selectedAptResident.primaryPhone.replace(/\D/g, '');
    const emailKey = (selectedAptResident.email || '').toLowerCase();
    const message = buildResidentCredentialsWhatsAppMessage({
      fullName: selectedAptResident.fullName,
      email: selectedAptResident.email || '—',
      password: sessionPasswords[emailKey],
      buildingCode: details.building.buildingCode,
      floorNumber: selectedApt.floorNumber,
      apartmentNumber: selectedApt.apartmentNumber,
      websiteUrl: siteConfig.websiteUrl,
      brandNameAr: siteConfig.brandNameAr,
    });
    return `https://wa.me/${cleanPhone}?text=${encodeURIComponent(message)}`;
  };

  return (
    <PageTransition className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 print:hidden">
        <div>
          <h1 className="text-2xl font-bold text-slate-950">
            {t('مستكشف مجمع دار السلام السكني', 'Dar Al-Salam Complex Explorer')}
          </h1>
          <p className="mt-1 text-xs text-slate-500">
            {t(
              'استعراض هرمي دقيق: 36 بناية · الطوابق من الأعلى للأسفل · إنشاء وتعديل بيانات الشقة وطباعة البطاقة وإرسال الإيميل وكلمة المرور عبر واتساب.',
              'Hierarchical explorer: 36 Buildings · Top-to-Bottom Floors · Create, edit, print & WhatsApp resident credentials.',
            )}
          </p>
        </div>

        {explorer && (
          <div className="flex flex-wrap gap-3 text-xs">
            <div className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 tabular-nums">
              <span className="text-slate-500">{t('الأبنية:', 'Buildings:')}</span>{' '}
              <strong className="text-slate-950">{explorer.stats.totalBuildings}</strong>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 tabular-nums">
              <span className="text-slate-500">{t('الشقق:', 'Apartments:')}</span>{' '}
              <strong className="text-slate-950">{explorer.stats.totalApartments}</strong>
            </div>
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 tabular-nums">
              <span className="text-emerald-800">{t('المسجلة لعملاء:', 'Linked Units:')}</span>{' '}
              <strong className="text-emerald-950">{explorer.stats.occupiedApartments}</strong>
            </div>
          </div>
        )}
      </div>

      {modalSuccess && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-900 print:hidden">
          {modalSuccess}
        </div>
      )}

      {/* Category Filter + Search */}
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setSelectedCategory('')}
            className={`rounded-xl px-3.5 py-2 text-xs font-semibold ${
              selectedCategory === ''
                ? 'bg-slate-900 text-white'
                : 'border border-slate-200 bg-white text-slate-700'
            }`}
          >
            {t('كل الفئات (36)', 'All (36)')}
          </button>
          {(explorer?.categories ?? []).map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setSelectedCategory(cat.categoryCode)}
              className={`rounded-xl px-3.5 py-2 text-xs font-semibold ${
                selectedCategory === cat.categoryCode
                  ? 'bg-blue-600 text-white'
                  : 'border border-slate-200 bg-white text-slate-700 hover:border-blue-600'
              }`}
            >
              {t(`فئة ${cat.categoryCode}`, `Cat ${cat.categoryCode}`)} ({cat.buildingsCount})
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute start-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            value={searchQ}
            onChange={(e) => setSearchQ(e.target.value)}
            placeholder={t('ابحث برمز البناية (AA1, E7...)', 'Search building (AA1, E7...)')}
            className="w-full rounded-xl border border-slate-200 bg-white py-2 ps-9 pe-3 text-xs focus:border-blue-600 focus:outline-none"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 print:hidden">
        {/* Buildings Grid */}
        <div className="lg:col-span-5 space-y-2 max-h-[680px] overflow-y-auto pe-1">
          {(explorer?.buildings ?? []).map((b) => {
            const active = selectedBuildingId === b.id;
            return (
              <button
                key={b.id}
                type="button"
                onClick={() => setSelectedBuildingId(b.id)}
                className={`flex w-full items-center justify-between rounded-xl border p-4 text-start transition-colors ${
                  active
                    ? 'border-blue-600 bg-blue-50/70'
                    : 'border-slate-200 bg-white hover:border-blue-400'
                }`}
              >
                <div className="flex items-center gap-3">
                  <Building2 className={`h-5 w-5 ${active ? 'text-blue-700' : 'text-slate-400'}`} />
                  <div>
                    <p className="font-mono text-sm font-bold text-slate-950">{b.buildingCode}</p>
                    <p className="text-[11px] text-slate-500">
                      {t(`فئة ${b.categoryCode}`, `Category ${b.categoryCode}`)} ·{' '}
                      {b.totalFloors} {t('طابق', 'floors')} · {b.apartmentsPerFloor}{' '}
                      {t('شقق/طابق', 'units/fl')}
                    </p>
                  </div>
                </div>
                <span className="font-mono text-xs font-semibold text-slate-700 tabular-nums">
                  {b.totalApartments} {t('شقة', 'apts')}
                </span>
              </button>
            );
          })}
        </div>

        {/* Building Floors Top-to-Bottom & Apartments */}
        <div className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white p-6">
          {!selectedBuildingId ? (
            <div className="py-20 text-center text-sm text-slate-500">
              {t(
                'اختر بناية من القائمة لاستعراض الطوابق من الأعلى إلى الأسفل وإنشاء أو تعديل حسابات الشقق.',
                'Select a building to inspect its top-to-bottom floors and manage apartment credentials.',
              )}
            </div>
          ) : loadingDetails || !details ? (
            <div className="py-20 text-center text-sm text-slate-500">
              {t('جارٍ تحميل خريطة الطوابق والشقق...', 'Loading floors and apartments...')}
            </div>
          ) : (
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4">
                <div>
                  <h2 className="text-lg font-bold text-slate-950">
                    {t(`بناية ${details.building.buildingCode}`, `Building ${details.building.buildingCode}`)}
                  </h2>
                  <p className="text-xs text-slate-500 tabular-nums">
                    {details.building.totalFloors} {t('طابق (من الأعلى للأسفل)', 'floors top-to-bottom')} ·{' '}
                    {details.building.totalApartments} {t('شقة', 'apartments')}
                  </p>
                </div>
              </div>

              <div className="mt-4 max-h-[560px] space-y-3 overflow-y-auto pe-1">
                {details.floors.map((fl) => {
                  const floorApts = details.apartments.filter((a) => a.floorNumber === fl.floorNumber);
                  return (
                    <div key={fl.id} className="rounded-xl border border-slate-100 bg-slate-50/70 p-3">
                      <p className="text-[11px] font-bold text-slate-500 tabular-nums">
                        {t(`الطابق ${fl.floorNumber}`, `Floor ${fl.floorNumber}`)}
                      </p>
                      <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
                        {floorApts.map((apt) => {
                          const linked = details.residentLinks.find((l) => l.apartmentId === apt.id);
                          return (
                            <button
                              key={apt.id}
                              type="button"
                              onClick={() => openApartmentModal(apt.id)}
                              className={`rounded-lg border p-2 text-start text-xs transition-colors ${
                                linked
                                  ? 'border-emerald-300 bg-emerald-50 text-emerald-950'
                                  : 'border-slate-200 bg-white text-slate-700 hover:border-blue-500'
                              }`}
                            >
                              <div className="flex items-center justify-between">
                                <span className="font-mono font-bold tabular-nums">{apt.apartmentNumber}</span>
                                {linked && <UserCheck className="h-3.5 w-3.5 text-emerald-700" />}
                              </div>
                              <p className="mt-1 truncate text-[10px] font-medium">
                                {linked ? linked.fullName : t('غير مسجلة — أضف حساب', 'Unregistered')}
                              </p>
                              {linked?.email && (
                                <p dir="ltr" className="truncate text-start font-mono text-[9px] text-emerald-800">
                                  {linked.email}
                                </p>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Apartment Account Provisioning / Editing / Credential Print Modal */}
      {linkingAptId && selectedApt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 print:hidden" role="dialog" aria-modal="true">
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-xl space-y-4 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-950">
                  {t(
                    `شقة ${selectedApt.apartmentNumber} — الطابق ${selectedApt.floorNumber} (${details?.building.buildingCode})`,
                    `Apartment ${selectedApt.apartmentNumber} — Floor ${selectedApt.floorNumber}`,
                  )}
                </h3>
                <p className="text-[11px] text-slate-500">
                  {t('إدارة بيانات الشقة، تعديل الحساب، طباعة البطاقة، أو إرسال بيانات الدخول عبر واتساب', 'Create, edit, print & WhatsApp official apartment credentials')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLinkingAptId(null)}
                aria-label={t('إغلاق', 'Close')}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {selectedAptResident && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-xs space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-bold text-emerald-950">
                      {t('المقيم المرتبط:', 'Linked Resident:')} {selectedAptResident.fullName}
                    </p>
                    {selectedAptResident.email && (
                      <p dir="ltr" className="text-start font-mono text-emerald-800">
                        {selectedAptResident.email}
                      </p>
                    )}
                    <p dir="ltr" className="text-start font-mono text-emerald-800">
                      {selectedAptResident.primaryPhone}
                    </p>
                  </div>
                </div>

                {/* Print Card & Send WhatsApp Buttons */}
                <div className="flex flex-wrap gap-2 border-t border-emerald-200/80 pt-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      if (!details) return;
                      const emailKey = (selectedAptResident.email || '').toLowerCase();
                      setPrintCardData({
                        fullName: selectedAptResident.fullName,
                        email: selectedAptResident.email || '—',
                        phone: selectedAptResident.primaryPhone,
                        password: sessionPasswords[emailKey],
                        buildingCode: details.building.buildingCode,
                        floorNumber: selectedApt.floorNumber,
                        apartmentNumber: selectedApt.apartmentNumber,
                        residencyType: selectedAptResident.residencyType,
                      });
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-[11px] font-semibold text-slate-800 hover:border-blue-600"
                  >
                    <Printer className="h-3.5 w-3.5 text-blue-600" />
                    <span>{t('طباعة بطاقة الحساب', 'Print Credential Card')}</span>
                  </button>

                  <a
                    href={getActiveWaLink()}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-emerald-700"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                    <span>{t('إرسال عبر واتساب مع الرابط', 'Send Credentials via WhatsApp')}</span>
                  </a>
                </div>
              </div>
            )}

            {/* Mode Switch */}
            <div className="flex flex-wrap gap-2">
              {selectedAptResident && selectedAptResident.profileId && (
                <button
                  type="button"
                  onClick={() => {
                    setModalError(null);
                    setModalMode('edit_account');
                  }}
                  className={`inline-flex flex-1 items-center justify-center gap-1 rounded-xl px-3 py-2 text-xs font-semibold ${
                    modalMode === 'edit_account'
                      ? 'bg-emerald-700 text-white'
                      : 'border border-slate-200 bg-white text-slate-700'
                  }`}
                >
                  <Edit3 className="h-3.5 w-3.5" />
                  <span>{t('تعديل البيانات', 'Edit Account')}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setModalError(null);
                  setModalMode('create_account');
                }}
                className={`inline-flex flex-1 items-center justify-center gap-1 rounded-xl px-3 py-2 text-xs font-semibold ${
                  modalMode === 'create_account'
                    ? 'bg-blue-600 text-white'
                    : 'border border-slate-200 bg-white text-slate-700'
                }`}
              >
                <KeyRound className="h-3.5 w-3.5" />
                <span>{t('حساب جديد للشقة', 'Create New')}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setModalError(null);
                  setModalMode('link_existing');
                }}
                className={`inline-flex flex-1 items-center justify-center gap-1 rounded-xl px-3 py-2 text-xs font-semibold ${
                  modalMode === 'link_existing'
                    ? 'bg-slate-900 text-white'
                    : 'border border-slate-200 bg-white text-slate-700'
                }`}
              >
                <UserCheck className="h-3.5 w-3.5" />
                <span>{t('ربط عميل حالي', 'Link Existing')}</span>
              </button>
            </div>

            {modalError && (
              <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                {modalError}
              </p>
            )}

            {modalMode === 'edit_account' && selectedAptResident?.profileId ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  setModalError(null);
                  editAptAccountMutation.mutate(selectedAptResident.profileId!);
                }}
                className="space-y-3"
              >
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">{t('الاسم الكامل', 'Full Name')}</label>
                    <input
                      required
                      value={editAccountForm.fullName}
                      onChange={(e) => setEditAccountForm((p) => ({ ...p, fullName: e.target.value }))}
                      className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">{t('رقم الهاتف', 'Phone')}</label>
                    <input
                      required
                      dir="ltr"
                      value={editAccountForm.phone}
                      onChange={(e) => setEditAccountForm((p) => ({ ...p, phone: e.target.value }))}
                      className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-left font-mono text-sm"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">{t('الإيميل الرسمي', 'Official Email')}</label>
                  <input
                    type="email"
                    required
                    dir="ltr"
                    value={editAccountForm.email}
                    onChange={(e) => setEditAccountForm((p) => ({ ...p, email: e.target.value }))}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-left font-mono text-sm"
                  />
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">
                      {t('كلمة مرور جديدة (اتركه فارغاً للإبقاء)', 'New Password (optional)')}
                    </label>
                    <input
                      type="text"
                      minLength={6}
                      dir="ltr"
                      value={editAccountForm.newPassword}
                      onChange={(e) => setEditAccountForm((p) => ({ ...p, newPassword: e.target.value }))}
                      placeholder={t('اختياري 6 أحرف+', 'Optional 6+ chars')}
                      className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-left font-mono text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">{t('صفة السكن', 'Residency Type')}</label>
                    <select
                      value={editAccountForm.residencyType}
                      onChange={(e) =>
                        setEditAccountForm((p) => ({ ...p, residencyType: e.target.value as 'owner' | 'tenant' }))
                      }
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                    >
                      <option value="tenant">{t('مستأجر', 'Tenant')}</option>
                      <option value="owner">{t('مالك', 'Owner')}</option>
                    </select>
                  </div>
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setLinkingAptId(null)}
                    className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700"
                  >
                    {t('إغلاق', 'Close')}
                  </button>
                  <button
                    type="submit"
                    disabled={editAptAccountMutation.isPending}
                    className="rounded-xl bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
                  >
                    {editAptAccountMutation.isPending ? t('جارٍ الحفظ...', 'Saving...') : t('حفظ التعديلات', 'Save Changes')}
                  </button>
                </div>
              </form>
            ) : modalMode === 'create_account' ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  setModalError(null);
                  createAptAccountMutation.mutate();
                }}
                className="space-y-3"
              >
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label htmlFor="apt-acc-name" className="block text-xs font-semibold text-slate-700">
                      {t('اسم الساكن', 'Resident Full Name')}
                    </label>
                    <input
                      id="apt-acc-name"
                      required
                      value={aptAccountForm.fullName}
                      onChange={(e) => setAptAccountForm((p) => ({ ...p, fullName: e.target.value }))}
                      placeholder={t('محمد جاسم', 'Full name')}
                      className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label htmlFor="apt-acc-phone" className="block text-xs font-semibold text-slate-700">
                      {t('رقم الهاتف المرتبط', 'Linked Phone')}
                    </label>
                    <input
                      id="apt-acc-phone"
                      required
                      dir="ltr"
                      value={aptAccountForm.phone}
                      onChange={(e) => setAptAccountForm((p) => ({ ...p, phone: e.target.value }))}
                      placeholder="+9647701234567"
                      className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-left font-mono text-sm"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="apt-acc-email" className="block text-xs font-semibold text-slate-700">
                    {t('الإيميل الرسمي للشقة', 'Official Apartment Email')}
                  </label>
                  <input
                    id="apt-acc-email"
                    type="email"
                    required
                    dir="ltr"
                    value={aptAccountForm.email}
                    onChange={(e) => setAptAccountForm((p) => ({ ...p, email: e.target.value }))}
                    placeholder="muhamad@ghaima.com"
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-left font-mono text-sm"
                  />
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label htmlFor="apt-acc-pw" className="block text-xs font-semibold text-slate-700">
                      {t('كلمة المرور (6 أحرف+)', 'Password (min 6 chars)')}
                    </label>
                    <input
                      id="apt-acc-pw"
                      type="text"
                      required
                      minLength={6}
                      dir="ltr"
                      value={aptAccountForm.password}
                      onChange={(e) => setAptAccountForm((p) => ({ ...p, password: e.target.value }))}
                      placeholder="Ghayma2026"
                      className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-left font-mono text-sm"
                    />
                  </div>
                  <div>
                    <label htmlFor="apt-acc-type" className="block text-xs font-semibold text-slate-700">
                      {t('صفة السكن', 'Residency Type')}
                    </label>
                    <select
                      id="apt-acc-type"
                      value={aptAccountForm.residencyType}
                      onChange={(e) =>
                        setAptAccountForm((p) => ({ ...p, residencyType: e.target.value as 'owner' | 'tenant' }))
                      }
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                    >
                      <option value="tenant">{t('مستأجر', 'Tenant')}</option>
                      <option value="owner">{t('مالك', 'Owner')}</option>
                    </select>
                  </div>
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setLinkingAptId(null)}
                    className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700"
                  >
                    {t('إلغاء', 'Cancel')}
                  </button>
                  <button
                    type="submit"
                    disabled={createAptAccountMutation.isPending}
                    className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                  >
                    {createAptAccountMutation.isPending
                      ? t('جارٍ الإنشاء...', 'Creating...')
                      : t('إنشاء حساب الشقة', 'Create Apartment Account')}
                  </button>
                </div>
              </form>
            ) : (
              <div className="space-y-4">
                <div>
                  <label htmlFor="link-existing-cust" className="block text-xs font-semibold text-slate-700">
                    {t('اختر العميل', 'Select Customer')}
                  </label>
                  <select
                    id="link-existing-cust"
                    value={linkCustomerId}
                    onChange={(e) => setLinkCustomerId(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                  >
                    <option value="">{t('اختر عميلاً...', 'Select customer...')}</option>
                    {(customersList?.customers ?? []).map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.fullName} ({c.primaryPhone})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="link-res-type" className="block text-xs font-semibold text-slate-700">
                    {t('صفة السكن', 'Residency Type')}
                  </label>
                  <select
                    id="link-res-type"
                    value={linkType}
                    onChange={(e) => setLinkType(e.target.value as 'owner' | 'tenant')}
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                  >
                    <option value="tenant">{t('مستأجر', 'Tenant')}</option>
                    <option value="owner">{t('مالك', 'Owner')}</option>
                  </select>
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setLinkingAptId(null)}
                    className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700"
                  >
                    {t('إلغاء', 'Cancel')}
                  </button>
                  <button
                    type="button"
                    disabled={!linkCustomerId || linkMutation.isPending}
                    onClick={() => linkMutation.mutate()}
                    className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
                  >
                    {t('تأكيد الربط', 'Link Resident')}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Printable Resident Credential Card Modal */}
      {printCardData && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/60 p-4 print:static print:bg-white print:p-0">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl space-y-4 print:border-0 print:shadow-none">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 print:hidden">
              <span className="text-sm font-bold text-slate-950">{t('بطاقة بيانات الدخول للشقة', 'Apartment Login Card')}</span>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white"
                >
                  <Printer className="h-3.5 w-3.5" />
                  <span>{t('طباعة', 'Print')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPrintCardData(null)}
                  className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="rounded-2xl border-2 border-blue-600/20 bg-slate-50 p-5 space-y-3">
              <BrandMark size="md" />
              <div className="border-t border-slate-200 pt-3 text-xs space-y-1.5">
                <p className="font-bold text-slate-950 text-sm">{printCardData.fullName}</p>
                <p className="text-slate-600">
                  مجمع دار السلام · بناية {printCardData.buildingCode} · طابق {printCardData.floorNumber} · شقة {printCardData.apartmentNumber}
                </p>
                <p className="text-slate-600">
                  {t('الهاتف:', 'Phone:')} <span dir="ltr" className="font-mono">{printCardData.phone}</span>
                </p>
              </div>
              <div className="rounded-xl border border-blue-200 bg-white p-3 text-xs space-y-1.5">
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">{t('البريد الرسمي:', 'Email:')}</span>
                  <span dir="ltr" className="font-mono font-bold text-blue-700">{printCardData.email}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">{t('كلمة المرور:', 'Password:')}</span>
                  <span dir="ltr" className="font-mono font-bold text-slate-950">
                    {printCardData.password || t('المسجلة مسبقاً', 'As configured')}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">{t('رابط الدخول:', 'Login URL:')}</span>
                  <span dir="ltr" className="font-mono text-slate-700">{siteConfig.websiteUrl}/login</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </PageTransition>
  );
};
