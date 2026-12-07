import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { KeyRound, Plus, ShieldAlert, ShieldCheck, Truck, UserPlus, Users, X } from 'lucide-react';
import { PageTransition } from '../../components/MotionPrimitives.tsx';
import { apiRequest } from '../../lib/apiClient.ts';
import { useAuth } from '../../lib/authContext.tsx';
import { useI18n } from '../../lib/i18n.tsx';
import {
  ALL_ROLES,
  canAssignRole,
  formatBaghdadDateTime,
  hasPermission,
  ROLE_PERMISSION_DEFAULTS,
  type RoleCode,
} from '../../utils/domainRules.ts';

interface UsersPayload {
  users: Array<{
    id: string;
    fullName: string;
    email: string | null;
    phone: string | null;
    accountType: string;
    isActive: boolean;
    hasPassword: boolean;
    roles: RoleCode[];
    createdAt: string;
    employee: { employeeCode: string; jobTitle: string; department: string } | null;
    customer: {
      id: string;
      customerCode: string;
      apartments: Array<{
        buildingCode: string;
        floorNumber: number;
        apartmentNumber: string;
        residencyType: string;
      }>;
    } | null;
  }>;
  roles: Array<{ code: RoleCode; nameAr: string; nameEn: string }>;
}

interface AuditPayload {
  logs: Array<{
    id: string;
    actorEmail: string | null;
    actorRole: string | null;
    action: string;
    targetTable: string;
    targetId: string | null;
    createdAt: string;
  }>;
}

interface ComplexResponse {
  buildings: Array<{
    id: number;
    categoryCode?: string;
    buildingCode: string;
    totalFloors: number;
    apartmentsPerFloor: number;
  }>;
}

interface BuildingApartmentsResponse {
  apartments: Array<{
    id: number;
    floorNumber: number;
    apartmentNumber: string;
    occupancyStatus: string;
  }>;
}

export const AdminUsersPage: React.FC = () => {
  const { actor } = useAuth();
  const { t, locale } = useI18n();
  const qc = useQueryClient();
  const actorRoles = actor?.roles ?? [];

  const [tab, setTab] = useState<'users' | 'matrix' | 'audit'>('users');
  const [roleGroupFilter, setRoleGroupFilter] = useState<'all' | 'staff' | 'couriers' | 'customers'>('all');
  const [showCreate, setShowCreate] = useState(false);
  const [formMsg, setFormMsg] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const [newUser, setNewUser] = useState({
    fullName: '',
    phone: '+964770',
    email: '',
    password: '',
    accountType: 'CUSTOMER' as 'EMPLOYEE' | 'ADMIN' | 'CUSTOMER',
    roleCode: 'CUSTOMER' as RoleCode,
    residencyType: 'tenant' as 'owner' | 'tenant',
    jobTitle: '',
    department: 'الاستقبال والتشغيل',
  });
  const [selectedBuildingId, setSelectedBuildingId] = useState<number>(0);
  const [selectedFloor, setSelectedFloor] = useState<number>(1);
  const [selectedApartmentId, setSelectedApartmentId] = useState<number>(0);

  const [resetTarget, setResetTarget] = useState<{ id: string; fullName: string; email: string | null } | null>(null);
  const [resetPasswordVal, setResetPasswordVal] = useState('');

  const { data, isLoading } = useQuery<UsersPayload>({
    queryKey: ['admin-users'],
    queryFn: () => apiRequest<UsersPayload>('/api/admin/users', { requireAuthToken: true }),
  });

  const canReadAudit = hasPermission(actorRoles, 'audit.read');
  const { data: auditData } = useQuery<AuditPayload>({
    queryKey: ['admin-audit-logs'],
    enabled: canReadAudit && tab === 'audit',
    queryFn: () => apiRequest<AuditPayload>('/api/admin/users/audit-logs', { requireAuthToken: true }),
  });

  const { data: complexData } = useQuery<ComplexResponse>({
    queryKey: ['public-complex'],
    enabled: showCreate && newUser.accountType === 'CUSTOMER',
    queryFn: () => apiRequest<ComplexResponse>('/api/public/complex'),
  });

  const { data: buildingApts } = useQuery<BuildingApartmentsResponse>({
    queryKey: ['public-building-apartments', selectedBuildingId],
    enabled: showCreate && newUser.accountType === 'CUSTOMER' && selectedBuildingId > 0,
    queryFn: () =>
      apiRequest<BuildingApartmentsResponse>(`/api/public/complex/buildings/${selectedBuildingId}/apartments`),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      apiRequest('/api/admin/users', {
        method: 'POST',
        requireAuthToken: true,
        body: JSON.stringify({
          fullName: newUser.fullName.trim(),
          email: newUser.email.trim(),
          password: newUser.password,
          phone: newUser.phone.trim(),
          accountType: newUser.accountType,
          roleCode: newUser.roleCode,
          apartmentId: newUser.accountType === 'CUSTOMER' && selectedApartmentId > 0 ? selectedApartmentId : undefined,
          residencyType: newUser.residencyType,
          jobTitle: newUser.jobTitle || undefined,
          department: newUser.department || undefined,
        }),
      }),
    onSuccess: () => {
      setShowCreate(false);
      setFormError(null);
      setFormMsg(t('تم إنشاء الحساب الرسمي وتفعيله مع ربط الهاتف بنجاح', 'Official account created and linked to phone successfully'));
      setNewUser({
        fullName: '',
        phone: '+964770',
        email: '',
        password: '',
        accountType: 'CUSTOMER',
        roleCode: 'CUSTOMER',
        residencyType: 'tenant',
        jobTitle: '',
        department: 'الاستقبال والتشغيل',
      });
      setSelectedBuildingId(0);
      setSelectedApartmentId(0);
      void qc.invalidateQueries({ queryKey: ['admin-users'] });
      void qc.invalidateQueries({ queryKey: ['admin-delivery'] });
    },
    onError: (err: unknown) => {
      setFormError(err instanceof Error ? err.message : t('تعذر إنشاء الحساب', 'Create failed'));
    },
  });

  const resetPasswordMutation = useMutation({
    mutationFn: () =>
      apiRequest(`/api/admin/users/${resetTarget!.id}/password`, {
        method: 'PATCH',
        requireAuthToken: true,
        body: JSON.stringify({ newPassword: resetPasswordVal }),
      }),
    onSuccess: () => {
      setFormMsg(
        t(
          `تم تحديث كلمة المرور للحساب ${resetTarget?.email || resetTarget?.fullName}`,
          `Password updated for ${resetTarget?.email || resetTarget?.fullName}`,
        ),
      );
      setResetTarget(null);
      setResetPasswordVal('');
      void qc.invalidateQueries({ queryKey: ['admin-users'] });
    },
    onError: (err: unknown) => {
      setFormMsg(err instanceof Error ? err.message : t('تعذر تحديث كلمة المرور', 'Password reset failed'));
    },
  });

  const roleMutation = useMutation({
    mutationFn: ({ profileId, roleCode, isActive }: { profileId: string; roleCode: RoleCode; isActive?: boolean }) =>
      apiRequest(`/api/admin/users/${profileId}/role`, {
        method: 'PATCH',
        requireAuthToken: true,
        body: JSON.stringify({ roleCode, isActive }),
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['admin-users'] });
    },
    onError: (err: unknown) => {
      setFormMsg(err instanceof Error ? err.message : t('تعذر تعديل الصلاحية', 'Role update rejected'));
    },
  });

  const assignableRoles = ALL_ROLES.filter((r) => canAssignRole(actorRoles, r));
  const canCreateStaff = hasPermission(actorRoles, 'users.create_employee');
  const canCreateAny =
    canCreateStaff ||
    hasPermission(actorRoles, 'users.create_customer') ||
    hasPermission(actorRoles, 'customers.write');

  const openPresetCreate = (preset: 'employee' | 'courier' | 'customer') => {
    setFormError(null);
    if (preset === 'courier') {
      setNewUser({
        fullName: '',
        phone: '+964770',
        email: '',
        password: '',
        accountType: 'EMPLOYEE',
        roleCode: 'DELIVERY',
        residencyType: 'tenant',
        jobTitle: 'مندوب استلام وتوصيل — دار السلام',
        department: 'التوصيل واللوجستيات',
      });
    } else if (preset === 'employee') {
      setNewUser({
        fullName: '',
        phone: '+964770',
        email: '',
        password: '',
        accountType: 'EMPLOYEE',
        roleCode: 'RECEPTION',
        residencyType: 'tenant',
        jobTitle: 'موظف استقبال وتشغيل',
        department: 'الاستقبال والتشغيل',
      });
    } else {
      setNewUser({
        fullName: '',
        phone: '+964770',
        email: '',
        password: '',
        accountType: 'CUSTOMER',
        roleCode: 'CUSTOMER',
        residencyType: 'tenant',
        jobTitle: '',
        department: '',
      });
    }
    setShowCreate(true);
  };

  const filteredUsers = (data?.users ?? []).filter((u) => {
    if (roleGroupFilter === 'couriers') return u.roles.includes('DELIVERY');
    if (roleGroupFilter === 'staff') {
      return u.roles.some((r) => ['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'RECEPTION', 'SALES', 'LAUNDRY_OPS', 'ACCOUNTANT'].includes(r));
    }
    if (roleGroupFilter === 'customers') return u.roles.includes('CUSTOMER');
    return true;
  });

  const activeBuilding = complexData?.buildings.find((b) => b.id === selectedBuildingId);
  const aptsOnFloor = (buildingApts?.apartments ?? []).filter((a) => a.floorNumber === selectedFloor);

  return (
    <PageTransition className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-950">
            {t('حسابات الموظفين والمندوبين وسكان الشقق', 'Staff, Courier & Apartment Accounts')}
          </h1>
          <p className="mt-1 text-xs text-slate-500">
            {t(
              'إضافة حسابات موظفي التشغيل والمحاسبة والمندوبين وحسابات الشقق بالبريد الرسمي وكلمة المرور والهاتف مع مصفوفة صلاحيات كاملة.',
              'Provision employee, courier (DELIVERY), and Dar Al-Salam apartment accounts with official email, password, and RBAC.',
            )}
          </p>
        </div>

        {canCreateAny && (
          <div className="flex flex-wrap gap-2">
            {canCreateStaff && (
              <>
                <button
                  type="button"
                  onClick={() => openPresetCreate('employee')}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:border-blue-600"
                >
                  <Users className="h-4 w-4 text-blue-600" />
                  <span>{t('إضافة حساب موظف', 'Add Staff Account')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => openPresetCreate('courier')}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                >
                  <Truck className="h-4 w-4" />
                  <span>{t('إضافة حساب مندوب', 'Add Courier Account')}</span>
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => openPresetCreate('customer')}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
            >
              <UserPlus className="h-4 w-4" />
              <span>{t('إضافة حساب شقة', 'Add Apartment Resident')}</span>
            </button>
          </div>
        )}
      </div>

      {formMsg && (
        <div className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-xs font-medium text-blue-900">
          {formMsg}
        </div>
      )}

      {showCreate && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setFormError(null);
            createMutation.mutate();
          }}
          className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4"
        >
          <h2 className="text-sm font-bold text-slate-950">
            {newUser.roleCode === 'DELIVERY'
              ? t('إنشاء حساب مندوب توصيل جديد (DELIVERY)', 'Create New Courier Account')
              : newUser.accountType === 'CUSTOMER'
                ? t('إنشاء بريد رسمي وكلمة مرور لشقة في دار السلام', 'Create Official Apartment Resident Account')
                : t('إنشاء حساب موظف جديد', 'Create New Employee Account')}
          </h2>

          {formError && (
            <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {formError}
            </p>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label htmlFor="acc-type" className="block text-xs font-semibold text-slate-700">
                {t('نوع الحساب', 'Account Type')}
              </label>
              <select
                id="acc-type"
                value={newUser.accountType}
                onChange={(e) => {
                  const nextType = e.target.value as 'EMPLOYEE' | 'ADMIN' | 'CUSTOMER';
                  setNewUser((p) => ({
                    ...p,
                    accountType: nextType,
                    roleCode: nextType === 'CUSTOMER' ? 'CUSTOMER' : nextType === 'ADMIN' ? 'ADMIN' : 'RECEPTION',
                  }));
                }}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
              >
                <option value="CUSTOMER">{t('عميل شقة (دار السلام)', 'Apartment Resident (CUSTOMER)')}</option>
                <option value="EMPLOYEE">{t('موظف / مندوب (EMPLOYEE)', 'Staff / Courier (EMPLOYEE)')}</option>
                <option value="ADMIN">{t('مدير (ADMIN)', 'Admin')}</option>
              </select>
            </div>

            <div>
              <label htmlFor="acc-fullname" className="block text-xs font-semibold text-slate-700">
                {t('الاسم الكامل', 'Full Name')}
              </label>
              <input
                id="acc-fullname"
                required
                value={newUser.fullName}
                onChange={(e) => setNewUser((p) => ({ ...p, fullName: e.target.value }))}
                placeholder={t('محمد جاسم', 'Full name')}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label htmlFor="acc-phone" className="block text-xs font-semibold text-slate-700">
                {t('رقم الهاتف المرتبط (+964)', 'Linked Phone (+964)')}
              </label>
              <input
                id="acc-phone"
                required
                dir="ltr"
                value={newUser.phone}
                onChange={(e) => setNewUser((p) => ({ ...p, phone: e.target.value }))}
                placeholder="+9647701234567"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-left font-mono text-sm"
              />
            </div>

            <div>
              <label htmlFor="acc-email" className="block text-xs font-semibold text-slate-700">
                {t('البريد الإلكتروني الرسمي', 'Official Email')}
              </label>
              <input
                id="acc-email"
                type="email"
                required
                dir="ltr"
                value={newUser.email}
                onChange={(e) => setNewUser((p) => ({ ...p, email: e.target.value }))}
                placeholder="staff@ghaymalaundary.store"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-left font-mono text-sm"
              />
            </div>

            <div>
              <label htmlFor="acc-password" className="block text-xs font-semibold text-slate-700">
                {t('كلمة المرور', 'Password')}
              </label>
              <input
                id="acc-password"
                type="text"
                required
                minLength={6}
                dir="ltr"
                value={newUser.password}
                onChange={(e) => setNewUser((p) => ({ ...p, password: e.target.value }))}
                placeholder="Ghayma2026"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-left font-mono text-sm"
              />
            </div>

            <div>
              <label htmlFor="acc-role" className="block text-xs font-semibold text-slate-700">
                {t('الدور الوظيفي', 'Role')}
              </label>
              <select
                id="acc-role"
                value={newUser.roleCode}
                onChange={(e) => setNewUser((p) => ({ ...p, roleCode: e.target.value as RoleCode }))}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
              >
                {assignableRoles.map((r) => (
                  <option key={r} value={r}>
                    {r === 'DELIVERY' ? 'DELIVERY (مندوب توصيل)' : r}
                  </option>
                ))}
              </select>
            </div>

            {newUser.accountType === 'CUSTOMER' ? (
              <>
                <div>
                  <label htmlFor="acc-building" className="block text-xs font-semibold text-slate-700">
                    {t('البناية في دار السلام', 'Dar Al-Salam Building')}
                  </label>
                  <select
                    id="acc-building"
                    value={selectedBuildingId || ''}
                    onChange={(e) => {
                      const bId = Number(e.target.value);
                      setSelectedBuildingId(bId);
                      const b = complexData?.buildings.find((x) => x.id === bId);
                      setSelectedFloor(b ? b.totalFloors : 1);
                      setSelectedApartmentId(0);
                    }}
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                  >
                    <option value="">{t('اختر البناية...', 'Select building...')}</option>
                    {(complexData?.buildings ?? []).map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.buildingCode} ({b.totalFloors} {t('طابق', 'fl')})
                      </option>
                    ))}
                  </select>
                </div>

                {activeBuilding && (
                  <>
                    <div>
                      <label htmlFor="acc-floor" className="block text-xs font-semibold text-slate-700">
                        {t('الطابق', 'Floor')}
                      </label>
                      <select
                        id="acc-floor"
                        value={selectedFloor}
                        onChange={(e) => {
                          setSelectedFloor(Number(e.target.value));
                          setSelectedApartmentId(0);
                        }}
                        className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                      >
                        {Array.from(
                          { length: activeBuilding.totalFloors },
                          (_, i) => activeBuilding.totalFloors - i,
                        ).map((fl) => (
                          <option key={fl} value={fl}>
                            {t(`الطابق ${fl}`, `Floor ${fl}`)}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label htmlFor="acc-apt" className="block text-xs font-semibold text-slate-700">
                        {t('الشقة', 'Apartment')}
                      </label>
                      <select
                        id="acc-apt"
                        value={selectedApartmentId || ''}
                        onChange={(e) => setSelectedApartmentId(Number(e.target.value))}
                        className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                      >
                        <option value="">{t('اختر الشقة...', 'Select apartment...')}</option>
                        {aptsOnFloor.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.apartmentNumber}
                          </option>
                        ))}
                      </select>
                    </div>
                  </>
                )}

                <div>
                  <label htmlFor="acc-residency" className="block text-xs font-semibold text-slate-700">
                    {t('صفة السكن', 'Residency Type')}
                  </label>
                  <select
                    id="acc-residency"
                    value={newUser.residencyType}
                    onChange={(e) =>
                      setNewUser((p) => ({ ...p, residencyType: e.target.value as 'owner' | 'tenant' }))
                    }
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                  >
                    <option value="tenant">{t('مستأجر', 'Tenant')}</option>
                    <option value="owner">{t('مالك', 'Owner')}</option>
                  </select>
                </div>
              </>
            ) : (
              <>
                <div>
                  <label htmlFor="acc-job" className="block text-xs font-semibold text-slate-700">
                    {t('المسمى الوظيفي', 'Job Title')}
                  </label>
                  <input
                    id="acc-job"
                    value={newUser.jobTitle}
                    onChange={(e) => setNewUser((p) => ({ ...p, jobTitle: e.target.value }))}
                    placeholder={t('مندوب توصيل / موظف غسيل', 'Job title')}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="acc-dept" className="block text-xs font-semibold text-slate-700">
                    {t('القسم', 'Department')}
                  </label>
                  <input
                    id="acc-dept"
                    value={newUser.department}
                    onChange={(e) => setNewUser((p) => ({ ...p, department: e.target.value }))}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
              </>
            )}
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700"
            >
              {t('إلغاء', 'Cancel')}
            </button>
            <button
              type="submit"
              disabled={createMutation.isPending}
              className="inline-flex items-center gap-1 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>{createMutation.isPending ? t('جارٍ الحفظ...', 'Saving...') : t('إنشاء الحساب الرسمي', 'Create Account')}</span>
            </button>
          </div>
        </form>
      )}

      {/* Tabs + Account Group Filter */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setTab('users')}
            className={`rounded-xl px-4 py-2 text-xs font-semibold ${
              tab === 'users' ? 'bg-slate-900 text-white' : 'border border-slate-200 bg-white text-slate-700'
            }`}
          >
            {t('الحسابات والأدوار', 'Accounts & Roles')}
          </button>
          <button
            type="button"
            onClick={() => setTab('matrix')}
            className={`rounded-xl px-4 py-2 text-xs font-semibold ${
              tab === 'matrix' ? 'bg-slate-900 text-white' : 'border border-slate-200 bg-white text-slate-700'
            }`}
          >
            {t('مصفوفة الصلاحيات', 'Permissions Matrix')}
          </button>
          {canReadAudit && (
            <button
              type="button"
              onClick={() => setTab('audit')}
              className={`rounded-xl px-4 py-2 text-xs font-semibold ${
                tab === 'audit' ? 'bg-slate-900 text-white' : 'border border-slate-200 bg-white text-slate-700'
              }`}
            >
              {t('سجل التدقيق الأمني', 'Security Audit Log')}
            </button>
          )}
        </div>

        {tab === 'users' && (
          <div className="flex flex-wrap gap-1.5">
            {[
              { id: 'all', label: t('الكل', 'All') },
              { id: 'staff', label: t('حسابات الموظفين والإدارة', 'Staff') },
              { id: 'couriers', label: t('حسابات المندوبين', 'Couriers') },
              { id: 'customers', label: t('سكان الشقق', 'Residents') },
            ].map((grp) => (
              <button
                key={grp.id}
                type="button"
                onClick={() => setRoleGroupFilter(grp.id as typeof roleGroupFilter)}
                className={`rounded-lg px-3 py-1.5 text-[11px] font-semibold ${
                  roleGroupFilter === grp.id
                    ? 'bg-blue-600 text-white'
                    : 'border border-slate-200 bg-white text-slate-600 hover:border-blue-500'
                }`}
              >
                {grp.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {tab === 'users' && (
        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <th className="px-4 py-3 text-start font-semibold">{t('المستخدم / الشقة', 'User / Apartment')}</th>
                <th className="px-4 py-3 text-start font-semibold">{t('الإيميل الرسمي والهاتف', 'Official Email & Phone')}</th>
                <th className="px-4 py-3 text-start font-semibold">{t('النوع', 'Type')}</th>
                <th className="px-4 py-3 text-start font-semibold">{t('الدور الحالي', 'Role')}</th>
                <th className="px-4 py-3 text-start font-semibold">{t('تغيير الدور / كلمة المرور', 'Actions')}</th>
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                <tr>
                  <td colSpan={5} className="p-6 text-center text-slate-500">
                    {t('جارٍ تحميل الحسابات...', 'Loading accounts...')}
                  </td>
                </tr>
              ) : filteredUsers.length === 0 ? (
                <tr>
                  <td colSpan={5} className="p-8 text-center text-slate-500">
                    {t('لا توجد حسابات في هذه الفئة بعد', 'No accounts in this filter')}
                  </td>
                </tr>
              ) : (
                filteredUsers.map((u) => {
                  const isSelf = u.id === actor?.profileId;
                  const targetIsSuper = u.roles.includes('SUPER_ADMIN');
                  const canEditTarget =
                    !isSelf &&
                    hasPermission(actorRoles, 'users.manage_staff') &&
                    (!targetIsSuper || actorRoles.includes('SUPER_ADMIN'));
                  const canResetPassword =
                    hasPermission(actorRoles, 'users.manage_staff') &&
                    (!targetIsSuper || actorRoles.includes('SUPER_ADMIN'));

                  return (
                    <tr key={u.id} className="border-b border-slate-100">
                      <td className="px-4 py-3">
                        <p className="font-bold text-slate-950">{u.fullName}</p>
                        {u.employee && (
                          <p className="text-[11px] text-slate-500">
                            {u.employee.employeeCode} · {u.employee.jobTitle}
                          </p>
                        )}
                        {u.customer && u.customer.apartments.length > 0 && (
                          <p className="text-[11px] text-emerald-700 tabular-nums">
                            {u.customer.apartments
                              .map((a) => `${a.buildingCode} · ${t('ط', 'Fl')} ${a.floorNumber} · ${a.apartmentNumber}`)
                              .join(' | ')}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        <p dir="ltr" className="text-start font-mono text-slate-900">
                          {u.email || '—'}
                        </p>
                        <p dir="ltr" className="text-start font-mono text-[11px] text-slate-500">
                          {u.phone || '—'}
                        </p>
                        {u.hasPassword && (
                          <span className="text-[10px] text-blue-700">
                            {t('دخول بكلمة مرور مفعّل', 'Password login active')}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-700">{u.accountType}</td>
                      <td className="px-4 py-3 font-mono font-bold text-blue-700">
                        {u.roles.join(', ')}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap items-center gap-2">
                          {canEditTarget ? (
                            <select
                              aria-label={t(`تغيير دور ${u.fullName}`, `Change role for ${u.fullName}`)}
                              value={u.roles[0] || 'CUSTOMER'}
                              onChange={(e) =>
                                roleMutation.mutate({
                                  profileId: u.id,
                                  roleCode: e.target.value as RoleCode,
                                })
                              }
                              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs"
                            >
                              {assignableRoles.map((r) => (
                                <option key={r} value={r}>
                                  {r}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                              <ShieldAlert className="h-3.5 w-3.5" />
                              {isSelf ? t('حسابك الحالي', 'Self-locked') : t('محمي', 'Protected')}
                            </span>
                          )}

                          {canResetPassword && (
                            <button
                              type="button"
                              onClick={() => {
                                setResetTarget({ id: u.id, fullName: u.fullName, email: u.email });
                                setResetPasswordVal('');
                              }}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:border-blue-600 hover:text-blue-700"
                            >
                              <KeyRound className="h-3 w-3" />
                              <span>{t('كلمة المرور', 'Reset PW')}</span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'matrix' && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {ALL_ROLES.map((r) => (
            <div key={r} className="rounded-2xl border border-slate-200 bg-white p-5">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-blue-600" />
                <h3 className="font-mono text-sm font-bold text-slate-950">{r}</h3>
              </div>
              <p className="mt-2 text-xs text-slate-600 leading-relaxed">
                {(ROLE_PERMISSION_DEFAULTS[r] ?? []).join(' · ')}
              </p>
            </div>
          ))}
        </div>
      )}

      {tab === 'audit' && (
        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <th className="px-4 py-3 text-start font-semibold">{t('العملية', 'Action')}</th>
                <th className="px-4 py-3 text-start font-semibold">{t('المنفذ', 'Actor')}</th>
                <th className="px-4 py-3 text-start font-semibold">{t('الجدول المستهدف', 'Target')}</th>
                <th className="px-4 py-3 text-start font-semibold">{t('الوقت', 'Timestamp')}</th>
              </tr>
            </thead>
            <tbody>
              {(auditData?.logs ?? []).map((log) => (
                <tr key={log.id} className="border-b border-slate-100">
                  <td className="px-4 py-2.5 font-mono font-bold text-slate-900">{log.action}</td>
                  <td className="px-4 py-2.5 text-slate-600">
                    {log.actorEmail || '—'} · {log.actorRole}
                  </td>
                  <td className="px-4 py-2.5 font-mono text-slate-500">
                    {log.targetTable} ({log.targetId?.slice(0, 8) || '—'})
                  </td>
                  <td className="px-4 py-2.5 text-slate-500 tabular-nums">
                    {formatBaghdadDateTime(log.createdAt, locale)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Reset Password Modal */}
      {resetTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4" role="dialog" aria-modal="true">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              resetPasswordMutation.mutate();
            }}
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-950">
                {t('تعيين كلمة مرور جديدة', 'Set New Password')}
              </h3>
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                aria-label={t('إغلاق', 'Close')}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs text-slate-600">
              {resetTarget.fullName} {resetTarget.email ? `(${resetTarget.email})` : ''}
            </p>
            <div>
              <label htmlFor="reset-pw-input" className="block text-xs font-semibold text-slate-700">
                {t('كلمة المرور الجديدة (6 أحرف على الأقل)', 'New Password (min 6 chars)')}
              </label>
              <input
                id="reset-pw-input"
                type="text"
                required
                minLength={6}
                dir="ltr"
                value={resetPasswordVal}
                onChange={(e) => setResetPasswordVal(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-slate-200 px-3 py-2 text-left font-mono text-sm"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700"
              >
                {t('إلغاء', 'Cancel')}
              </button>
              <button
                type="submit"
                disabled={resetPasswordVal.length < 6 || resetPasswordMutation.isPending}
                className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
              >
                {t('حفظ كلمة المرور', 'Save Password')}
              </button>
            </div>
          </form>
        </div>
      )}
    </PageTransition>
  );
};
