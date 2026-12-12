import { NextFunction, Request, Response } from 'express';
import { eq, sql } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import { customers, employees, profiles, roles, userRoles } from '../../src/db/schema.ts';
import { hasPermission, type RoleCode } from '../../src/utils/domainRules.ts';
import { resolveEffectiveRoles } from '../modules/auth/authPolicy.ts';
import { verifySessionToken } from '../utils/passwordAuth.ts';
import { verifySupabaseAccessToken } from '../utils/supabaseAdmin.ts';

export const SESSION_COOKIE_NAME = 'ghm_session';

export interface AuthenticatedActor {
  profileId: string;
  supabaseUserId: string | null;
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
  authSource?: 'cookie' | 'bearer';
}

export function parseCookieHeader(cookieHeader: string | undefined): Record<string, string> {
  if (!cookieHeader) return {};
  const result: Record<string, string> = {};
  for (const part of cookieHeader.split(';')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = part.slice(0, eqIdx).trim();
    const val = part.slice(eqIdx + 1).trim();
    try {
      result[key] = decodeURIComponent(val);
    } catch {
      result[key] = val;
    }
  }
  return result;
}

export function setSessionCookie(req: Request, res: Response, sessionToken: string) {
  const isHttps =
    req.secure ||
    req.headers['x-forwarded-proto'] === 'https' ||
    process.env.NODE_ENV === 'production';

  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(sessionToken)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${12 * 60 * 60}`,
    isHttps ? 'SameSite=None' : 'SameSite=Lax',
  ];
  if (isHttps) {
    parts.push('Secure', 'Partitioned');
  }
  res.append('Set-Cookie', parts.join('; '));
}

export function clearSessionCookie(req: Request, res: Response) {
  const isHttps =
    req.secure ||
    req.headers['x-forwarded-proto'] === 'https' ||
    process.env.NODE_ENV === 'production';

  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'Max-Age=0',
    isHttps ? 'SameSite=None' : 'SameSite=Lax',
  ];
  if (isHttps) {
    parts.push('Secure', 'Partitioned');
  }
  res.append('Set-Cookie', parts.join('; '));
}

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

  const roleCodes = resolveEffectiveRoles({
    assignedRoles: assignedRoleRows.map((r) => r.code),
    accountType: profile.accountType,
    profileRole: profile.role,
  });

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
    supabaseUserId: profile.supabaseUserId ?? null,
    email: profile.email,
    phone: profile.phone,
    fullName: profile.fullName,
    accountType: profile.accountType,
    roles: roleCodes,
    employeeId: empRow?.id ?? null,
    customerId: custRow?.id ?? null,
  };
}

export async function resolveProvisionedSupabaseActor(supabaseToken: string): Promise<AuthenticatedActor> {
  const verifiedUser = await verifySupabaseAccessToken(supabaseToken);

  // 1. Lookup by supabase_user_id
  let [profile] = await db
    .select()
    .from(profiles)
    .where(eq(profiles.supabaseUserId, verifiedUser.id))
    .limit(1);

  // 2. Match Admin-provisioned profile by verified official email and bind supabase_user_id
  if (!profile && verifiedUser.email) {
    const [byEmail] = await db
      .select()
      .from(profiles)
      .where(sql`lower(${profiles.email}) = ${verifiedUser.email}`)
      .limit(1);

    if (byEmail) {
      if (!byEmail.supabaseUserId && verifiedUser.emailVerified) {
        const [linked] = await db
          .update(profiles)
          .set({ supabaseUserId: verifiedUser.id, updatedAt: new Date() })
          .where(eq(profiles.id, byEmail.id))
          .returning();
        profile = linked;
      } else if (!byEmail.supabaseUserId && !verifiedUser.emailVerified) {
        console.warn('[SupabaseAuth] Profile matched by email but Supabase email is not confirmed yet:', {
          profileId: byEmail.id,
          email: verifiedUser.email,
        });
        throw new Error('EMAIL_NOT_VERIFIED');
      } else if (byEmail.supabaseUserId === verifiedUser.id) {
        profile = byEmail;
      } else {
        console.error('[SupabaseAuth] Profile email mapped to a different supabase_user_id:', {
          profileId: byEmail.id,
          email: verifiedUser.email,
          existingSupabaseUserId: byEmail.supabaseUserId,
          tokenSupabaseUserId: verifiedUser.id,
        });
      }
    }
  }

  // Strictly no automatic self-registration and no email-only SUPER_ADMIN grant
  if (!profile) {
    console.warn('[SupabaseAuth] Authenticated Supabase user has no provisioned profile:', {
      supabaseUserId: verifiedUser.id,
      email: verifiedUser.email,
    });
    throw new Error('ACCOUNT_NOT_PROVISIONED');
  }

  const actor = await loadActorByProfileId(profile.id);
  if (!actor) {
    console.error('[SupabaseAuth] Profile found but actor failed to load:', { profileId: profile.id });
    throw new Error('ACCOUNT_NOT_PROVISIONED');
  }
  return actor;
}

async function authenticateTokenString(token: string): Promise<AuthenticatedActor> {
  if (token.startsWith('ghm_sess.')) {
    const verified = verifySessionToken(token);
    if (!verified) throw new Error('INVALID_TOKEN');
    const actor = await loadActorByProfileId(verified.profileId);
    if (!actor) throw new Error('ACCOUNT_NOT_PROVISIONED');
    return actor;
  }

  return resolveProvisionedSupabaseActor(token);
}

function extractRequestToken(req: Request): { token: string | null; source: 'cookie' | 'bearer' | null } {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const bearer = authHeader.slice('Bearer '.length).trim();
    if (bearer) return { token: bearer, source: 'bearer' };
  }

  const cookies = parseCookieHeader(req.headers.cookie);
  if (cookies[SESSION_COOKIE_NAME]) {
    return { token: cookies[SESSION_COOKIE_NAME], source: 'cookie' };
  }

  return { token: null, source: null };
}

function passesCookieCsrfCheck(req: Request): boolean {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return true;
  }

  const host = (req.headers.host || '').split(':')[0].toLowerCase();
  const origin = req.headers.origin;
  if (origin) {
    try {
      const originHost = new URL(origin).hostname.toLowerCase();
      if (originHost === host || originHost === 'localhost' || originHost === '127.0.0.1') {
        return true;
      }
    } catch {
      return false;
    }
  }

  const requestedWith = req.headers['x-requested-with'];
  if (typeof requestedWith === 'string' && requestedWith.trim().length > 0) {
    return true;
  }

  return !origin;
}

export async function requireAuth(req: AuthRequest, res: Response, next: NextFunction) {
  const { token, source } = extractRequestToken(req);
  if (!token || !source) {
    return res.status(401).json({ error: 'غير مصرح: يرجى تسجيل الدخول أولاً' });
  }

  if (source === 'cookie' && !passesCookieCsrfCheck(req)) {
    return res.status(403).json({ error: 'رفض أمني (CSRF): مصدر الطلب غير متطابق' });
  }

  try {
    req.actor = await authenticateTokenString(token);
    req.authSource = source;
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
    console.warn('Auth verification rejected:', reason);
    return res.status(401).json({ error: 'جلسة المصادقة غير صالحة أو منتهية' });
  }
}

export async function optionalAuth(req: AuthRequest, _res: Response, next: NextFunction) {
  const { token, source } = extractRequestToken(req);
  if (!token || !source) {
    return next();
  }

  try {
    req.actor = await authenticateTokenString(token);
    req.authSource = source;
  } catch {
    // Ignore invalid optional auth on public routes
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
