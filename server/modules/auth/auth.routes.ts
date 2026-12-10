import { Router } from 'express';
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

authRouter.get('/me', optionalAuth, async (req: AuthRequest, res) => {
  if (!req.actor) {
    return res.status(200).json({ actor: null });
  }
  return res.json({ actor: req.actor });
});

authRouter.post('/login', loginLimiter, async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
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
      return res.status(401).json({
        error: 'البريد الإلكتروني الرسمي أو كلمة المرور غير صحيحة',
      });
    }

    if (!profile.passwordHash) {
      return res.status(400).json({
        error:
          'هذا الحساب لا يملك كلمة مرور محلية بعد؛ يرجى تسجيل الدخول عبر بيانات Supabase المعتمدة أو مراجعة الإدارة لتعيين كلمة مرور الشقة.',
      });
    }

    if (!verifyPassword(parsed.data.password, profile.passwordHash)) {
      return res.status(401).json({
        error: 'البريد الإلكتروني الرسمي أو كلمة المرور غير صحيحة',
      });
    }

    if (!profile.isActive) {
      return res.status(403).json({
        error: 'تم إيقاف هذا الحساب من قبل إدارة غيمة لوندري',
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
  } catch (err) {
    console.error('Official email login error:', err);
    return res.status(500).json({ error: 'حدث خطأ أثناء التحقق من بيانات الدخول' });
  }
});

const exchangeSessionSchema = z.object({
  accessToken: z.string().min(10).optional(),
});

authRouter.post('/session', loginLimiter, async (req, res) => {
  const parsed = exchangeSessionSchema.safeParse(req.body ?? {});
  const authHeader = req.headers.authorization;
  const bearerToken =
    authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice('Bearer '.length).trim() : '';
  const accessToken = (parsed.success ? parsed.data.accessToken : undefined) || bearerToken;

  if (!accessToken) {
    return res.status(400).json({ error: 'رمز جلسة Supabase مفقود' });
  }

  try {
    const actor = await resolveProvisionedSupabaseActor(accessToken);
    const sessionToken = signSessionToken(actor.profileId);
    setSessionCookie(req, res, sessionToken);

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
    if (err instanceof Error && err.message === 'ACCOUNT_NOT_PROVISIONED') {
      return res.status(403).json({
        error: 'هذا الحساب غير مسجل لدى غيمة لوندري؛ يرجى مراجعة الإدارة لتفعيل الحساب.',
      });
    }
    if (err instanceof Error && err.message === 'ACCOUNT_DISABLED') {
      return res.status(403).json({ error: 'تم تعطيل هذا الحساب من قبل الإدارة' });
    }
    if (err instanceof Error && err.message === 'SUPABASE_NOT_CONFIGURED') {
      return res.status(503).json({ error: 'مصادقة Supabase غير مفعلة في إعدادات الخادم بعد' });
    }
    return res.status(401).json({ error: 'تعذر التحقق من جلسة Supabase' });
  }
});

authRouter.post('/logout', async (req, res) => {
  clearSessionCookie(req, res);
  return res.json({ ok: true });
});
