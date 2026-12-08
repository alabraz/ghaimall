import { NextFunction, Request, Response } from 'express';
import { eq, sql } from 'drizzle-orm';
import { adminAuth } from '../../src/lib/firebase-admin.ts';
import { db } from '../../src/db/index.ts';
import { customers, employees, profiles, roles, userRoles } from '../../src/db/schema.ts';
import { hasPermission, type RoleCode } from '../../src/utils/domainRules.ts';
import { verifySessionToken } from '../utils/passwordAuth.ts';

export interface AuthenticatedActor {
  profileId: string;
  firebaseUid: string;
  email: string | null;
  phone: string | null;
  fullName: string;
  accountType: string;
  roles: RoleCode[];
  employeeId: string | null;
  customerId: string | null;
}

export interface AuthRequest extends Request {
  actor?: AuthenticatedActor;
}

const BOOTSTRAP_SUPER_ADMIN_EMAIL = (
  process.env.SUPER_ADMIN_EMAIL || 'muhamadalabraz@gmail.com'
).toLowerCase();

export async function loadActorByProfileId(profileId: string): Promise<AuthenticatedActor | null> {
  const [profile] = await db.select().from(profiles).where(eq(profiles.id, profileId)).limit(1);
  if (!profile) return null;
  if (!profile.isActive) {
    throw new Error('ACCOUNT_DISABLED');
  }

  const assignedRoleRows = await db
    .select({ code: roles.code })
    .from(userRoles)
    .innerJoin(roles, eq(userRoles.roleId, roles.id))
    .where(eq(userRoles.profileId, profile.id));

  const roleCodes = assignedRoleRows.map((r) => r.code as RoleCode);
  if (roleCodes.length === 0) {
    roleCodes.push('CUSTOMER');
  }

  const [empRow] = await db
    .select({ id: employees.id })
    .from(employees)
    .where(eq(employees.profileId, profile.id));

  const [custRow] = await db
    .select({ id: customers.id })
    .from(customers)
    .where(eq(customers.profileId, profile.id));

  return {
    profileId: profile.id,
    firebaseUid: profile.firebaseUid,
    email: profile.email,
    phone: profile.phone,
    fullName: profile.fullName,
    accountType: profile.accountType,
    roles: roleCodes,
    employeeId: empRow?.id ?? null,
    customerId: custRow?.id ?? null,
  };
}

async function resolveProvisionedFirebaseActor(decoded: {
  uid: string;
  email?: string;
  name?: string;
  phone_number?: string;
}): Promise<AuthenticatedActor> {
  const email = decoded.email ? decoded.email.toLowerCase() : null;
  const phone = decoded.phone_number ?? null;
  const displayName = decoded.name || email?.split('@')[0] || phone || 'مدير النظام';

  // 1. Direct lookup by Firebase UID
  let [profile] = await db
    .select()
    .from(profiles)
    .where(eq(profiles.firebaseUid, decoded.uid))
    .limit(1);

  // 2. Match pre-provisioned account by official email created by Admin
  if (!profile && email) {
    const [byEmail] = await db
      .select()
      .from(profiles)
      .where(sql`lower(${profiles.email}) = ${email}`)
      .limit(1);
    if (byEmail) {
      if (byEmail.firebaseUid.startsWith('pending:') || byEmail.firebaseUid.startsWith('local:')) {
        const [linked] = await db
          .update(profiles)
          .set({ firebaseUid: decoded.uid, updatedAt: new Date() })
          .where(eq(profiles.id, byEmail.id))
          .returning();
        profile = linked;
      } else {
        profile = byEmail;
      }
    }
  }

  // 3. Match pre-provisioned account by verified phone number created by Admin
  if (!profile && phone) {
    const [byPhone] = await db
      .select()
      .from(profiles)
      .where(eq(profiles.phone, phone))
      .limit(1);
    if (byPhone) {
      if (byPhone.firebaseUid.startsWith('pending:') || byPhone.firebaseUid.startsWith('local:')) {
        const [linked] = await db
          .update(profiles)
          .set({
            firebaseUid: decoded.uid,
            phoneVerified: true,
            phoneVerificationMethod: 'sms_otp',
            updatedAt: new Date(),
          })
          .where(eq(profiles.id, byPhone.id))
          .returning();
        profile = linked;
      } else {
        profile = byPhone;
      }
    }
  }

  // 4. ONLY allow automatic bootstrap for the designated SUPER_ADMIN_EMAIL.
  // Regular apartment residents and staff CANNOT auto-register; Admin must create their accounts.
  if (!profile) {
    const isBootstrapSuperAdmin = email !== null && email === BOOTSTRAP_SUPER_ADMIN_EMAIL;
    if (!isBootstrapSuperAdmin) {
      throw new Error('ACCOUNT_NOT_PROVISIONED');
    }

    const [inserted] = await db
      .insert(profiles)
      .values({
        firebaseUid: decoded.uid,
        fullName: displayName,
        email,
        phone,
        phoneVerified: Boolean(phone),
        phoneVerificationMethod: phone ? 'sms_otp' : 'unverified',
        accountType: 'ADMIN',
        isActive: true,
      })
      .returning();

    profile = inserted;

    const [roleRow] = await db.select().from(roles).where(eq(roles.code, 'SUPER_ADMIN'));
    if (roleRow) {
      await db
        .insert(userRoles)
        .values({ profileId: profile.id, roleId: roleRow.id })
        .onConflictDoNothing();
    }

    await db
      .insert(employees)
      .values({
        profileId: profile.id,
        employeeCode: `GHM-E-${profile.id.slice(0, 6).toUpperCase()}`,
        jobTitle: 'المدير العام للنظام',
        department: 'الإدارة العليا',
        canCreateEmployees: true,
        canCreateCustomers: true,
        financialAccessScope: 'full',
      })
      .onConflictDoNothing();
  }

  // Ensure designated SUPER_ADMIN_EMAIL retains SUPER_ADMIN role even if profile existed prior to role seeding
  if (email === BOOTSTRAP_SUPER_ADMIN_EMAIL) {
    const [superRole] = await db.select().from(roles).where(eq(roles.code, 'SUPER_ADMIN'));
    if (superRole) {
      await db
        .insert(userRoles)
        .values({ profileId: profile.id, roleId: superRole.id })
        .onConflictDoNothing();
    }
  }

  const actor = await loadActorByProfileId(profile.id);
  if (!actor) throw new Error('ACCOUNT_NOT_PROVISIONED');
  return actor;
}

async function authenticateBearerToken(token: string): Promise<AuthenticatedActor> {
  // Check server-signed official email/password session token first
  if (token.startsWith('ghm_sess.')) {
    const verified = verifySessionToken(token);
    if (!verified) throw new Error('INVALID_TOKEN');
    const actor = await loadActorByProfileId(verified.profileId);
    if (!actor) throw new Error('ACCOUNT_NOT_PROVISIONED');
    return actor;
  }

  // Otherwise verify Firebase ID token (Google / Firebase Auth)
  const decoded = await adminAuth.verifyIdToken(token);
  return resolveProvisionedFirebaseActor(decoded);
}

export async function requireAuth(req: AuthRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'غير مصرح: رمز المصادقة مفقود' });
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    return res.status(401).json({ error: 'غير مصرح: رمز المصادقة فارغ' });
  }

  try {
    req.actor = await authenticateBearerToken(token);
    return next();
  } catch (err: unknown) {
    if (err instanceof Error && err.message === 'ACCOUNT_DISABLED') {
      return res.status(403).json({ error: 'تم تعطيل هذا الحساب من قبل الإدارة' });
    }
    if (err instanceof Error && err.message === 'ACCOUNT_NOT_PROVISIONED') {
      return res.status(403).json({
        error:
          'هذا الحساب غير مسجل؛ يتم إنشاء حسابات الشقق والموظفين وكلمات المرور من لوحة الإدارة فقط.',
      });
    }
    const reason = err instanceof Error ? err.message : 'TOKEN_VERIFICATION_FAILED';
    console.warn('Auth token verification rejected:', reason);
    return res.status(401).json({ error: 'جلسة المصادقة غير صالحة أو منتهية' });
  }
}

export async function optionalAuth(req: AuthRequest, _res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return next();
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) return next();

  try {
    req.actor = await authenticateBearerToken(token);
  } catch {
    // Ignore unauthenticated or unprovisioned optional auth on public booking
  }
  return next();
}

export function requirePermission(permission: string) {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.actor) {
      return res.status(401).json({ error: 'المصادقة مطلوبة' });
    }
    if (!hasPermission(req.actor.roles, permission)) {
      return res.status(403).json({ error: 'صلاحيات غير كافية لتنفيذ هذه العملية' });
    }
    return next();
  };
}

export function requireAnyRole(...allowed: RoleCode[]) {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.actor) {
      return res.status(401).json({ error: 'المصادقة مطلوبة' });
    }
    const ok =
      req.actor.roles.includes('SUPER_ADMIN') ||
      req.actor.roles.some((r) => allowed.includes(r));
    if (!ok) {
      return res.status(403).json({ error: 'الدور الوظيفي غير مخول للوصول إلى هذا المورد' });
    }
    return next();
  };
}
