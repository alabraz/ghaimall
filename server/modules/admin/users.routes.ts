import { Router } from 'express';
import { desc, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../../src/db/index.ts';
import {
  apartments,
  auditLogs,
  buildings,
  customerAddresses,
  customers,
  employees,
  profiles,
  roles,
  userRoles,
} from '../../../src/db/schema.ts';
import { adminAuth } from '../../../src/lib/firebase-admin.ts';
import { requireAuth, requirePermission, type AuthRequest } from '../../middleware/auth.ts';
import { writeAuditLog } from '../../utils/audit.ts';
import { hashPassword } from '../../utils/passwordAuth.ts';
import {
  ALL_ROLES,
  canAssignRole,
  hasPermission,
  type RoleCode,
} from '../../../src/utils/domainRules.ts';

export const usersAdminRouter = Router();

usersAdminRouter.use(requireAuth);

usersAdminRouter.get('/', requirePermission('users.read'), async (_req, res) => {
  try {
    const allProfiles = await db
      .select({
        id: profiles.id,
        firebaseUid: profiles.firebaseUid,
        fullName: profiles.fullName,
        username: profiles.username,
        email: profiles.email,
        phone: profiles.phone,
        accountType: profiles.accountType,
        isActive: profiles.isActive,
        createdAt: profiles.createdAt,
        hasPassword: sql<boolean>`(${profiles.passwordHash} IS NOT NULL)`,
      })
      .from(profiles)
      .orderBy(desc(profiles.createdAt));

    const allEmployees = await db.select().from(employees);
    const allCustomers = await db.select().from(customers);
    const allAddresses = await db
      .select({
        customerId: customerAddresses.customerId,
        residencyType: customerAddresses.residencyType,
        apartmentNumber: apartments.apartmentNumber,
        floorNumber: apartments.floorNumber,
        buildingCode: buildings.buildingCode,
      })
      .from(customerAddresses)
      .innerJoin(apartments, eq(customerAddresses.apartmentId, apartments.id))
      .innerJoin(buildings, eq(apartments.buildingId, buildings.id));

    const allRoles = await db.select().from(roles);
    const allUserRoles = await db.select().from(userRoles);

    const roleById = new Map(allRoles.map((r) => [r.id, r]));
    const empByProfile = new Map(allEmployees.map((e) => [e.profileId, e]));
    const custByProfile = new Map(
      allCustomers.filter((c) => c.profileId).map((c) => [c.profileId!, c]),
    );

    const users = allProfiles.map((p) => {
      const assigned = allUserRoles
        .filter((ur) => ur.profileId === p.id)
        .map((ur) => roleById.get(ur.roleId)?.code)
        .filter(Boolean);
      const cust = custByProfile.get(p.id) ?? null;
      const apartmentLinks = cust ? allAddresses.filter((a) => a.customerId === cust.id) : [];

      return {
        ...p,
        roles: assigned,
        employee: empByProfile.get(p.id) ?? null,
        customer: cust ? { id: cust.id, customerCode: cust.customerCode, apartments: apartmentLinks } : null,
      };
    });

    return res.json({ users, roles: allRoles });
  } catch (err) {
    console.error('List users error:', err);
    return res.status(500).json({ error: 'تعذر تحميل قائمة المستخدمين' });
  }
});

const createAccountSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  username: z.string().trim().min(3).max(50).optional(),
  email: z.string().trim().email().max(160),
  password: z.string().min(6).max(128),
  phone: z.string().trim().min(8).max(20),
  accountType: z.enum(['EMPLOYEE', 'ADMIN', 'CUSTOMER']),
  roleCode: z.enum([
    'SUPER_ADMIN',
    'ADMIN',
    'MANAGER',
    'RECEPTION',
    'SALES',
    'LAUNDRY_OPS',
    'DELIVERY',
    'ACCOUNTANT',
    'CUSTOMER',
  ]),
  apartmentId: z.number().int().positive().optional(),
  residencyType: z.enum(['owner', 'tenant']).default('tenant'),
  jobTitle: z.string().max(100).optional(),
  department: z.string().max(100).optional(),
  branch: z.string().max(100).optional(),
  canCreateEmployees: z.boolean().optional(),
  canCreateCustomers: z.boolean().optional(),
  financialAccessScope: z.enum(['none', 'collection', 'full']).optional(),
});

usersAdminRouter.post('/', async (req: AuthRequest, res) => {
  const actor = req.actor!;
  const parsed = createAccountSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'بيانات الحساب غير صالحة؛ تأكد من البريد وكلمة المرور والهاتف', details: parsed.error.flatten() });
  }

  const input = parsed.data;
  const isCreatingCustomerOnly = input.accountType === 'CUSTOMER' && input.roleCode === 'CUSTOMER';
  const hasPermissionToCreate = isCreatingCustomerOnly
    ? hasPermission(actor.roles, 'users.create_customer') ||
      hasPermission(actor.roles, 'customers.write') ||
      hasPermission(actor.roles, 'users.create_employee')
    : hasPermission(actor.roles, 'users.create_employee');

  if (!hasPermissionToCreate || !canAssignRole(actor.roles, input.roleCode)) {
    return res.status(403).json({
      error: 'غير مسموح لك بإنشاء أو تعيين هذا الدور الوظيفي (منع تصعيد الصلاحيات)',
    });
  }

  const normalizedEmail = input.email.toLowerCase();

  try {
    const existingEmail = await db
      .select({ id: profiles.id })
      .from(profiles)
      .where(sql`lower(${profiles.email}) = ${normalizedEmail}`)
      .limit(1);

    if (existingEmail.length > 0) {
      return res.status(409).json({ error: 'البريد الإلكتروني الرسمي مستخدم لحساب آخر بالفعل' });
    }

    const passwordHash = hashPassword(input.password);
    let firebaseUid = `local:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`;

    // Attempt optional Firebase Auth creation if IAM allows; PostgreSQL scrypt auth remains authoritative
    try {
      const fbUser = await adminAuth.createUser({
        email: normalizedEmail,
        password: input.password,
        displayName: input.fullName,
      });
      firebaseUid = fbUser.uid;
    } catch {
      // Safe fallback to local scrypt-verified Cloud SQL profile
    }

    const created = await db.transaction(async (tx) => {
      if (input.apartmentId) {
        const [apt] = await tx
          .select()
          .from(apartments)
          .where(eq(apartments.id, input.apartmentId));
        if (!apt) throw new Error('APARTMENT_NOT_FOUND');
      }

      const [profile] = await tx
        .insert(profiles)
        .values({
          firebaseUid,
          fullName: input.fullName,
          username: input.username ?? null,
          email: normalizedEmail,
          passwordHash,
          phone: input.phone,
          phoneVerified: false,
          phoneVerificationMethod: 'admin_provisioned',
          accountType: input.accountType,
          isActive: true,
        })
        .returning({
          id: profiles.id,
          fullName: profiles.fullName,
          email: profiles.email,
          phone: profiles.phone,
          accountType: profiles.accountType,
          isActive: profiles.isActive,
        });

      const [roleRow] = await tx.select().from(roles).where(eq(roles.code, input.roleCode));
      if (roleRow) {
        await tx.insert(userRoles).values({
          profileId: profile.id,
          roleId: roleRow.id,
          assignedByProfileId: actor.profileId,
        });
      }

      if (input.accountType === 'EMPLOYEE' || input.accountType === 'ADMIN') {
        await tx.insert(employees).values({
          profileId: profile.id,
          employeeCode: `GHM-E-${Math.floor(1000 + Math.random() * 8999)}`,
          jobTitle: input.jobTitle || roleRow?.nameAr || 'موظف',
          department: input.department || 'التشغيل',
          branch: input.branch || 'دار السلام - بغداد',
          canCreateEmployees: Boolean(input.canCreateEmployees && actor.roles.includes('SUPER_ADMIN')),
          canCreateCustomers: input.canCreateCustomers ?? true,
          financialAccessScope: input.financialAccessScope ?? 'none',
        });
      } else {
        const [cust] = await tx
          .insert(customers)
          .values({
            profileId: profile.id,
            customerCode: `GHM-C-${Math.floor(10000 + Math.random() * 89999)}`,
            fullName: input.fullName,
            email: normalizedEmail,
            primaryPhone: input.phone,
          })
          .returning();

        if (input.apartmentId) {
          await tx
            .insert(customerAddresses)
            .values({
              customerId: cust.id,
              apartmentId: input.apartmentId,
              residencyType: input.residencyType,
              isPrimary: true,
            })
            .onConflictDoNothing();

          await tx
            .update(apartments)
            .set({ occupancyStatus: 'occupied' })
            .where(eq(apartments.id, input.apartmentId));
        }
      }

      return profile;
    });

    await writeAuditLog({
      actorProfileId: actor.profileId,
      actorEmail: actor.email,
      actorRole: actor.roles.join(','),
      action: 'CREATE_USER_ACCOUNT',
      targetTable: 'profiles',
      targetId: created.id,
      metadata: {
        email: normalizedEmail,
        roleCode: input.roleCode,
        accountType: input.accountType,
        apartmentId: input.apartmentId ?? null,
      },
      ipAddress: req.ip,
    });

    return res.status(201).json({ profile: created });
  } catch (err: unknown) {
    if (err instanceof Error && err.message === 'APARTMENT_NOT_FOUND') {
      return res.status(400).json({ error: 'الشقة المحددة غير موجودة' });
    }
    console.error('Create user error:', err);
    return res.status(500).json({ error: 'تعذر إنشاء الحساب؛ تحقق من عدم تكرار البريد الإلكتروني' });
  }
});

const resetPasswordSchema = z.object({
  newPassword: z.string().min(6).max(128),
});

usersAdminRouter.patch(
  '/:profileId/password',
  requirePermission('users.manage_staff'),
  async (req: AuthRequest, res) => {
    const actor = req.actor!;
    const targetProfileId = req.params.profileId;
    const parsed = resetPasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'كلمة المرور الجديدة يجب أن تكون 6 أحرف على الأقل' });
    }

    const [targetProfile] = await db
      .select()
      .from(profiles)
      .where(eq(profiles.id, targetProfileId));
    if (!targetProfile) {
      return res.status(404).json({ error: 'الحساب غير موجود' });
    }

    const currentRolesRows = await db
      .select({ code: roles.code })
      .from(userRoles)
      .innerJoin(roles, eq(userRoles.roleId, roles.id))
      .where(eq(userRoles.profileId, targetProfileId));
    const targetRoles = currentRolesRows.map((r) => r.code as RoleCode);

    if (targetRoles.includes('SUPER_ADMIN') && !actor.roles.includes('SUPER_ADMIN')) {
      return res.status(403).json({ error: 'لا يملك Admin صلاحية تعديل كلمة مرور Super Admin' });
    }

    const newHash = hashPassword(parsed.data.newPassword);
    await db
      .update(profiles)
      .set({ passwordHash: newHash, updatedAt: new Date() })
      .where(eq(profiles.id, targetProfileId));

    if (!targetProfile.firebaseUid.startsWith('pending:') && !targetProfile.firebaseUid.startsWith('local:')) {
      try {
        await adminAuth.updateUser(targetProfile.firebaseUid, {
          password: parsed.data.newPassword,
        });
      } catch {
        // DB scrypt hash remains authoritative
      }
    }

    await writeAuditLog({
      actorProfileId: actor.profileId,
      actorEmail: actor.email,
      actorRole: actor.roles.join(','),
      action: 'RESET_USER_PASSWORD',
      targetTable: 'profiles',
      targetId: targetProfileId,
      ipAddress: req.ip,
    });

    return res.json({ updated: true });
  },
);

const updateRoleSchema = z.object({
  roleCode: z.enum(ALL_ROLES as [RoleCode, ...RoleCode[]]),
  isActive: z.boolean().optional(),
});

usersAdminRouter.patch('/:profileId/role', requirePermission('users.manage_staff'), async (req: AuthRequest, res) => {
  const actor = req.actor!;
  const targetProfileId = req.params.profileId;

  // Prevent self-role modification
  if (targetProfileId === actor.profileId) {
    return res.status(403).json({ error: 'لا يمكن للمستخدم تعديل دوره الوظيفي بنفسه' });
  }

  const parsed = updateRoleSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'بيانات التحديث غير صالحة' });
  }

  const [targetProfile] = await db
    .select()
    .from(profiles)
    .where(eq(profiles.id, targetProfileId));
  if (!targetProfile) {
    return res.status(404).json({ error: 'الحساب غير موجود' });
  }

  const currentRolesRows = await db
    .select({ code: roles.code })
    .from(userRoles)
    .innerJoin(roles, eq(userRoles.roleId, roles.id))
    .where(eq(userRoles.profileId, targetProfileId));
  const currentRoles = currentRolesRows.map((r) => r.code as RoleCode);

  // Admin cannot edit Super Admin
  if (currentRoles.includes('SUPER_ADMIN') && !actor.roles.includes('SUPER_ADMIN')) {
    return res.status(403).json({ error: 'لا يملك Admin صلاحية تعديل حساب Super Admin' });
  }

  if (!canAssignRole(actor.roles, parsed.data.roleCode)) {
    return res.status(403).json({ error: 'غير مصرح لك بتعيين هذا الدور' });
  }

  const [newRole] = await db.select().from(roles).where(eq(roles.code, parsed.data.roleCode));
  if (!newRole) {
    return res.status(400).json({ error: 'الدور غير موجود' });
  }

  await db.transaction(async (tx) => {
    await tx.delete(userRoles).where(eq(userRoles.profileId, targetProfileId));
    await tx.insert(userRoles).values({
      profileId: targetProfileId,
      roleId: newRole.id,
      assignedByProfileId: actor.profileId,
    });
    if (typeof parsed.data.isActive === 'boolean') {
      await tx
        .update(profiles)
        .set({ isActive: parsed.data.isActive, updatedAt: new Date() })
        .where(eq(profiles.id, targetProfileId));
    }
  });

  // Sync Firebase Custom Claims if user already has a real Firebase UID
  if (!targetProfile.firebaseUid.startsWith('pending:') && !targetProfile.firebaseUid.startsWith('local:')) {
    try {
      await adminAuth.setCustomUserClaims(targetProfile.firebaseUid, {
        role: parsed.data.roleCode,
      });
    } catch {
      // Custom claims require IAM on hosted tier; DB RBAC remains authoritative
    }
  }

  await writeAuditLog({
    actorProfileId: actor.profileId,
    actorEmail: actor.email,
    actorRole: actor.roles.join(','),
    action: 'UPDATE_USER_ROLE',
    targetTable: 'user_roles',
    targetId: targetProfileId,
    metadata: { previousRoles: currentRoles, newRole: parsed.data.roleCode, isActive: parsed.data.isActive },
    ipAddress: req.ip,
  });

  return res.json({ updated: true, roleCode: parsed.data.roleCode });
});

usersAdminRouter.get('/audit-logs', requirePermission('audit.read'), async (_req, res) => {
  const logs = await db
    .select()
    .from(auditLogs)
    .orderBy(desc(auditLogs.createdAt))
    .limit(150);
  return res.json({ logs });
});
