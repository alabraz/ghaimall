import type { RoleCode } from '../../../src/utils/domainRules.ts';

export const STAFF_ROLE_CODES: ReadonlySet<RoleCode> = new Set([
  'SUPER_ADMIN',
  'ADMIN',
  'MANAGER',
  'RECEPTION',
  'SALES',
  'LAUNDRY_OPS',
  'DELIVERY',
  'ACCOUNTANT',
]);

export function normalizeRoleAlias(code: string): RoleCode {
  const upper = code.trim().toUpperCase();
  if (upper === 'RESIDENT') return 'CUSTOMER';
  if (upper === 'STAFF') return 'RECEPTION';
  return upper as RoleCode;
}

/**
 * Only non-Supabase residential CUSTOMER accounts may verify a local apartment `password_hash`.
 * Accounts linked to Supabase Auth (`supabaseUserId` present) or any non-CUSTOMER account
 * (ADMIN / EMPLOYEE) must NEVER fall into the local `password_hash` path.
 */
export function canUseLocalApartmentPassword(profile: {
  supabaseUserId?: string | null;
  accountType?: string | null;
}): boolean {
  if (profile.supabaseUserId && profile.supabaseUserId.trim().length > 0) {
    return false;
  }
  const normalizedAccountType = (profile.accountType || 'CUSTOMER').trim().toUpperCase();
  return normalizedAccountType === 'CUSTOMER';
}

export function resolveEffectiveRoles(params: {
  assignedRoles: string[];
  accountType?: string | null;
  profileRole?: string | null;
}): RoleCode[] {
  const normalizedAssigned = Array.from(
    new Set(
      params.assignedRoles
        .map((r) => normalizeRoleAlias(r))
        .filter((r) => r.length > 0),
    ),
  );
  if (normalizedAssigned.length > 0) {
    return normalizedAssigned;
  }

  const normalizedAccountType = (params.accountType || 'CUSTOMER').trim().toUpperCase();
  const normalizedProfileRole = (params.profileRole || '').trim().toUpperCase();

  if (normalizedProfileRole === 'SUPER_ADMIN') {
    return ['SUPER_ADMIN'];
  }
  if (normalizedAccountType === 'ADMIN' || normalizedProfileRole === 'ADMIN') {
    return ['ADMIN'];
  }
  if (normalizedAccountType === 'EMPLOYEE' || normalizedProfileRole === 'STAFF') {
    if (
      normalizedProfileRole &&
      normalizedProfileRole !== 'STAFF' &&
      STAFF_ROLE_CODES.has(normalizedProfileRole as RoleCode)
    ) {
      return [normalizedProfileRole as RoleCode];
    }
    return ['RECEPTION'];
  }

  return ['CUSTOMER'];
}

export function isStaffRoleList(roles: RoleCode[]): boolean {
  return roles.some((role) => STAFF_ROLE_CODES.has(role));
}
