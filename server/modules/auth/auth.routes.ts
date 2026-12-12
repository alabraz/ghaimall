import { Router, type Request, type Response } from 'express';
import rateLimit from 'express-rate-limit';
import { eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../../src/db/index.ts';
import { profiles } from '../../../src/db/schema.ts';
import {
  clearSessionCookie,
  loadActorByProfileId,
  optionalAuth,
  resolveProvisionedSupabaseActor,
  setSessionCookie,
  type AuthRequest,
} from '../../middleware/auth.ts';
import { writeAuditLog } from '../../utils/audit.ts';
import { signSessionToken, verifyPassword } from '../../utils/passwordAuth.ts';
import { getSupabaseServerConfig } from '../../utils/supabaseAdmin.ts';
import { canUseLocalApartmentPassword } from './authPolicy.ts';

export const authRouter = Router();

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 25,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'تم تجاوز عدد محاولات تسجيل الدخول المسموحة؛ يرجى المحاولة لاحقاً' },
});

const loginSchema = z.object({
  email: z.string().trim().email().max(160),
  password: z.string().min(6).max(128),
});

const exchangeSessionSchema = z.object({
  accessToken: z.string().min(10).optional(),
});

function extractBearerSupabaseToken(req: Request): string {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return '';
  const bearer = authHeader.slice('Bearer '.length).trim();
  if (!bearer || bearer.startsWith('ghm_sess.')) return '';
  return bearer;
}

async function establishSupabaseSession(req: Request, res: Response, accessToken: string) {
  try {
    const actor = await resolveProvisionedSupabaseActor(accessToken);
    const sessionToken = signSessionToken(actor.profileId);
    setSessionCookie(req, res, sessionToken);

    await db
      .update(profiles)
      .set({ updatedAt: new Date() })
      .where(eq(profiles.id, actor.profileId));

    await writeAuditLog({
      actorProfileId: actor.profileId,
      actorEmail: actor.email,
      actorRole: actor.roles.join(','),
      action: 'AUTH_SUPABASE_SESSION_ESTABLISHED',
      targetTable: 'profiles',
      targetId: actor.profileId,
      ipAddress: req.ip,
    });

    return res.json({ actor });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    const code = (err as { code?: string } | null)?.code;
    console.error('[Auth] Supabase session establishment failed:', {
      path: req.originalUrl,
      message,
      code,
      stack: err instanceof Error ? err.stack : undefined,
    });

    if (message === 'ACCOUNT_NOT_PROVISIONED') {
      return res.status(403).json({
        error: 'هذا الحساب غير مسجل لدى غيمة لوندري؛ يرجى مراجعة الإدارة لتفعيل الحساب.',
      });
    }
    if (message === 'EMAIL_NOT_VERIFIED') {
      return res.status(403).json({
        error: 'البريد الإلكتروني غير مؤكد في Supabase Auth بعد؛ يرجى تأكيد البريد أو تفعيله من لوحة Supabase.',
      });
    }
    if (message === 'ACCOUNT_DISABLED') {
      return res.status(403).json({ error: 'تم تعطيل هذا الحساب من قبل الإدارة' });
    }
    if (message === 'SUPABASE_NOT_CONFIGURED') {
      return res.status(503).json({ error: 'مصادقة Supabase غير مفعلة في إعدادات الخادم بعد' });
    }
    return res.status(401).json({ error: 'تعذر التحقق من جلسة Supabase' });
  }
}

// Strict public-only client auth config (never expose secret keys)
authRouter.get('/config', (_req, res) => {
  const cfg = getSupabaseServerConfig();
  return res.json({
    supabaseConfigured: cfg.isPublicConfigured,
    supabaseUrl: cfg.isPublicConfigured ? cfg.url : null,
    supabasePublishableKey: cfg.isPublicConfigured ? cfg.publishableKey : null,
  });
});

authRouter.get('/me', optionalAuth, async (req: AuthRequest, res) => {
  if (!req.actor) {
    return res.status(200).json({ actor: null });
  }
  return res.json({ actor: req.actor });
});

authRouter.post('/session', loginLimiter, async (req, res) => {
  const parsed = exchangeSessionSchema.safeParse(req.body ?? {});
  const bearerToken = extractBearerSupabaseToken(req);
  const accessToken = (parsed.success ? parsed.data.accessToken?.trim() : undefined) || bearerToken;

  if (!accessToken) {
    return res.status(400).json({ error: 'رمز جلسة Supabase مفقود' });
  }

  return establishSupabaseSession(req, res, accessToken);
});

authRouter.post('/login', loginLimiter, async (req, res) => {
  // Support Supabase access_token submission directly on /api/auth/login as well as /api/auth/session
  const tokenParsed = exchangeSessionSchema.safeParse(req.body ?? {});
  const directAccessToken =
    (tokenParsed.success && tokenParsed.data.accessToken ? tokenParsed.data.accessToken.trim() : '') ||
    extractBearerSupabaseToken(req);

  if (directAccessToken && (!req.body || !('password' in req.body))) {
    return establishSupabaseSession(req, res, directAccessToken);
  }

  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    console.warn('[Auth /login] Validation failed for login request body');
    return res.status(400).json({ error: 'يرجى إدخال البريد الرسمي وكلمة المرور بشكل صحيح' });
  }

  const normalizedEmail = parsed.data.email.toLowerCase();

  try {
    const [profile] = await db
      .select()
      .from(profiles)
      .where(sql`lower(${profiles.email}) = ${normalizedEmail}`)
      .limit(1);

    if (!profile) {
      console.warn('[Auth /login] Profile not found:', { email: normalizedEmail });
      return res.status(401).json({
        error: 'البريد الإلكتروني الرسمي أو كلمة المرور غير صحيحة',
      });
    }

    if (!profile.isActive) {
      console.warn('[Auth /login] Disabled account login attempt:', {
        profileId: profile.id,
        email: normalizedEmail,
      });
      return res.status(403).json({
        error: 'تم إيقاف هذا الحساب من قبل إدارة غيمة لوندري',
      });
    }

    // Supabase-linked profiles and non-CUSTOMER profiles (ADMIN / EMPLOYEE) must NEVER
    // verify local apartment password_hash or emit the missing-local-password error.
    if (!canUseLocalApartmentPassword(profile)) {
      console.warn('[Auth /login] Blocked local apartment password fallback for Supabase/staff account:', {
        profileId: profile.id,
        email: normalizedEmail,
        accountType: profile.accountType,
        hasSupabaseUserId: Boolean(profile.supabaseUserId),
      });
      return res.status(401).json({
        error: 'بيانات الدخول غير صحيحة أو يجب تسجيل الدخول عبر مصادقة Supabase المعتمدة لهذا الحساب',
      });
    }

    if (!profile.passwordHash) {
      console.warn('[Auth /login] Residential profile has no local password hash assigned yet:', {
        profileId: profile.id,
        email: normalizedEmail,
      });
      return res.status(400).json({
        error: 'لم يتم تعيين كلمة مرور محلية لهذا الحساب السكني بعد؛ يرجى مراجعة الإدارة لتعيين كلمة مرور الشقة.',
      });
    }

    if (!verifyPassword(parsed.data.password, profile.passwordHash)) {
      console.warn('[Auth /login] Invalid local apartment password:', {
        profileId: profile.id,
        email: normalizedEmail,
      });
      return res.status(401).json({
        error: 'البريد الإلكتروني الرسمي أو كلمة المرور غير صحيحة',
      });
    }

    const actor = await loadActorByProfileId(profile.id);
    if (!actor) {
      return res.status(401).json({ error: 'تعذر تحميل ملف المستخدم' });
    }

    const token = signSessionToken(profile.id);
    setSessionCookie(req, res, token);

    await db
      .update(profiles)
      .set({ updatedAt: new Date() })
      .where(eq(profiles.id, profile.id));

    await writeAuditLog({
      actorProfileId: actor.profileId,
      actorEmail: actor.email,
      actorRole: actor.roles.join(','),
      action: 'AUTH_OFFICIAL_EMAIL_LOGIN',
      targetTable: 'profiles',
      targetId: actor.profileId,
      ipAddress: req.ip,
    });

    return res.json({ actor });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    const code = (err as { code?: string } | null)?.code;
    console.error('[Auth /login] Unexpected login error:', {
      email: normalizedEmail,
      message,
      code,
      stack: err instanceof Error ? err.stack : undefined,
    });
    return res.status(500).json({ error: 'حدث خطأ أثناء التحقق من بيانات الدخول' });
  }
});

authRouter.post('/logout', async (req, res) => {
  clearSessionCookie(req, res);
  return res.json({ ok: true });
});
