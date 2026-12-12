import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canUseLocalApartmentPassword,
  isStaffRoleList,
  normalizeRoleAlias,
  resolveEffectiveRoles,
} from '../server/modules/auth/authPolicy.ts';

test('canUseLocalApartmentPassword strictly allows only local non-Supabase CUSTOMER profiles', () => {
  assert.equal(
    canUseLocalApartmentPassword({ supabaseUserId: null, accountType: 'CUSTOMER' }),
    true,
  );
  assert.equal(
    canUseLocalApartmentPassword({ supabaseUserId: '', accountType: 'CUSTOMER' }),
    true,
  );

  // Supabase-linked accounts must NEVER enter local password_hash path
  assert.equal(
    canUseLocalApartmentPassword({
      supabaseUserId: '74ea490b-9de2-4245-a46b-29801683ae44',
      accountType: 'ADMIN',
    }),
    false,
  );
  assert.equal(
    canUseLocalApartmentPassword({
      supabaseUserId: '74ea490b-9de2-4245-a46b-29801683ae44',
      accountType: 'CUSTOMER',
    }),
    false,
  );

  // Staff/Admin profiles without supabaseUserId must also NEVER enter local apartment password path
  assert.equal(
    canUseLocalApartmentPassword({ supabaseUserId: null, accountType: 'ADMIN' }),
    false,
  );
  assert.equal(
    canUseLocalApartmentPassword({ supabaseUserId: null, accountType: 'EMPLOYEE' }),
    false,
  );
});

test('resolveEffectiveRoles respects user_roles first and falls back to accountType/role for ADMIN and EMPLOYEE', () => {
  assert.deepEqual(
    resolveEffectiveRoles({
      assignedRoles: ['super_admin', 'admin'],
      accountType: 'ADMIN',
      profileRole: 'admin',
    }),
    ['SUPER_ADMIN', 'ADMIN'],
  );

  assert.deepEqual(
    resolveEffectiveRoles({
      assignedRoles: [],
      accountType: 'ADMIN',
      profileRole: 'admin',
    }),
    ['ADMIN'],
  );

  assert.deepEqual(
    resolveEffectiveRoles({
      assignedRoles: [],
      accountType: 'ADMIN',
      profileRole: 'super_admin',
    }),
    ['SUPER_ADMIN'],
  );

  assert.deepEqual(
    resolveEffectiveRoles({
      assignedRoles: [],
      accountType: 'EMPLOYEE',
      profileRole: 'delivery',
    }),
    ['DELIVERY'],
  );

  assert.deepEqual(
    resolveEffectiveRoles({
      assignedRoles: [],
      accountType: 'CUSTOMER',
      profileRole: 'customer',
    }),
    ['CUSTOMER'],
  );

  assert.equal(normalizeRoleAlias('resident'), 'CUSTOMER');
  assert.equal(normalizeRoleAlias('staff'), 'RECEPTION');
  assert.equal(isStaffRoleList(['ADMIN']), true);
  assert.equal(isStaffRoleList(['CUSTOMER']), false);
});
