import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../../src/db/index.ts';
import { profiles } from '../../../src/db/schema.ts';
import { loadActorByProfileId } from '../../middleware/auth.ts';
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
          'هذا الحساب مرتبط بتسجيل الدخول عبر Google ولا يملك كلمة مرور محلية؛ يرجى الضغط على زر "تسجيل الدخول بحساب Google".',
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

    return res.json({ token, actor });
  } catch (err) {
    console.error('Official email login error:', err);
    return res.status(500).json({ error: 'حدث خطأ أثناء التحقق من بيانات الدخول' });
  }
});
