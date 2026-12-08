import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Eye, EyeOff, KeyRound, Lock, Mail, ShieldCheck } from 'lucide-react';
import { PageTransition } from '../../components/MotionPrimitives.tsx';
import { auth, googleAuthProvider, signInWithPopup } from '../../lib/firebase.ts';
import { useAuth } from '../../lib/authContext.tsx';
import { useI18n } from '../../lib/i18n.tsx';

export const LoginPage: React.FC = () => {
  const { t } = useI18n();
  const { actor, isStaff, loading, error: contextError, loginWithOfficialCredentials, refreshProfile } = useAuth();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!loading && actor) {
      navigate(isStaff ? '/admin' : '/portal', { replace: true });
    }
  }, [actor, isStaff, loading, navigate]);

  const handleOfficialLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (!email.trim() || password.length < 6) {
      setAuthError(
        t(
          'يرجى إدخال البريد الإلكتروني الرسمي وكلمة المرور (6 أحرف على الأقل)',
          'Please enter your official email and password (minimum 6 characters).',
        ),
      );
      return;
    }

    setBusy(true);
    try {
      await loginWithOfficialCredentials(email.trim(), password);
    } catch (err) {
      setAuthError(
        err instanceof Error
          ? err.message
          : t('البريد الإلكتروني الرسمي أو كلمة المرور غير صحيحة', 'Invalid official email or password'),
      );
    } finally {
      setBusy(false);
    }
  };

  const handleGoogleLogin = async () => {
    setAuthError(null);
    setBusy(true);
    try {
      await signInWithPopup(auth, googleAuthProvider);
      await refreshProfile();
    } catch (err: unknown) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code || '')
          : '';
      if (code === 'auth/popup-blocked') {
        setAuthError(
          t(
            'المتصفح منع فتح نافذة تسجيل الدخول المنبثقة (Popup). يرجى السماح بالنوافذ المنبثقة أو فتح الموقع في تبويب مستقل ثم المحاولة مجدداً.',
            'Browser blocked the sign-in popup. Please allow popups or open the app in a standalone tab.',
          ),
        );
      } else if (code === 'auth/unauthorized-domain') {
        setAuthError(
          t(
            `النطاق الحالي (${window.location.hostname}) غير مضاف ضمن النطاقات المصرح بها (Authorized Domains) في Firebase Authentication.`,
            `Current domain (${window.location.hostname}) is not authorized in Firebase Authentication settings.`,
          ),
        );
      } else if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setAuthError(
          t('تم إغلاق نافذة تسجيل الدخول قبل إتمام المصادقة.', 'Sign-in popup was closed before completing authentication.'),
        );
      } else {
        setAuthError(
          err instanceof Error ? err.message : t('تعذر تسجيل الدخول عبر Google', 'Google Sign-In failed'),
        );
      }
    } finally {
      setBusy(false);
    }
  };

  const displayError = authError || contextError;

  return (
    <PageTransition className="mx-auto max-w-lg px-4 py-14 sm:px-6">
      <div className="rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        <div className="flex items-center gap-2 text-xs font-semibold text-blue-700">
          <ShieldCheck className="h-4 w-4" />
          <span>{t('دخول الحسابات الرسمية المعتمدة', 'Admin-Provisioned Account Sign-In')}</span>
        </div>
        <h1 className="mt-2 text-2xl font-bold text-slate-950">
          {t('تسجيل الدخول إلى غيمة لوندري', 'Sign In to Ghayma Laundry')}
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-600">
          {t(
            'تسجيل الدخول مخصص للحسابات المنشأة من قبل الإدارة (الإيميل الرسمي وكلمة المرور لكل شقة في مجمع دار السلام) — لا يوجد تسجيل ذاتي تلقائي.',
            'Sign-in is restricted to Admin-provisioned apartment and staff accounts. Automatic self-registration is disabled.',
          )}
        </p>

        {/* Official Email + Password Form */}
        <form onSubmit={handleOfficialLogin} className="mt-6 space-y-4">
          <div>
            <label htmlFor="ghaima-official-email" className="block text-xs font-semibold text-slate-700">
              {t('البريد الإلكتروني الرسمي', 'Official Email')}
            </label>
            <div className="relative mt-1.5">
              <Mail className="pointer-events-none absolute start-3.5 top-3 h-4 w-4 text-slate-400" />
              <input
                id="ghaima-official-email"
                type="email"
                required
                autoComplete="email"
                dir="ltr"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="muhamad@ghaima.com"
                className="w-full rounded-xl border border-slate-200 py-2.5 ps-10 pe-4 text-left font-mono text-sm focus:border-blue-600 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label htmlFor="ghaima-official-password" className="block text-xs font-semibold text-slate-700">
              {t('كلمة المرور', 'Password')}
            </label>
            <div className="relative mt-1.5">
              <Lock className="pointer-events-none absolute start-3.5 top-3 h-4 w-4 text-slate-400" />
              <input
                id="ghaima-official-password"
                type={showPassword ? 'text' : 'password'}
                required
                minLength={6}
                autoComplete="current-password"
                dir="ltr"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full rounded-xl border border-slate-200 py-2.5 ps-10 pe-11 text-left font-mono text-sm focus:border-blue-600 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? t('إخفاء كلمة المرور', 'Hide password') : t('إظهار كلمة المرور', 'Show password')}
                className="absolute end-3 top-2.5 rounded-md p-1 text-slate-400 hover:text-slate-700"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-xl bg-blue-600 py-3 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60 transition-colors"
          >
            {busy
              ? t('جارٍ التحقق...', 'Verifying...')
              : t('تسجيل الدخول بالإيميل الرسمي', 'Sign In with Official Email')}
          </button>
        </form>

        <div className="my-6 flex items-center gap-3 text-xs text-slate-400">
          <span className="h-px flex-1 bg-slate-200" />
          <span>{t('دخول الإدارة والموظفين المخولين', 'Authorized Admin & Staff Google Sign-In')}</span>
          <span className="h-px flex-1 bg-slate-200" />
        </div>

        {/* Google Sign-In (restricted by server to Admin-provisioned accounts + Super Admin) */}
        <button
          type="button"
          disabled={busy}
          onClick={handleGoogleLogin}
          className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-900 py-3 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60 transition-colors"
        >
          <KeyRound className="h-4 w-4" />
          <span>{t('تسجيل الدخول بحساب Google', 'Continue with Google')}</span>
        </button>

        {displayError && (
          <p role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-xs leading-relaxed text-red-700">
            {displayError}
          </p>
        )}

        <div className="mt-6 rounded-xl border border-slate-100 bg-slate-50 px-4 py-3 text-xs leading-relaxed text-slate-600">
          {t(
            'إذا كنت مقيماً في مجمع دار السلام ولم تستلم بيانات شقتك بعد، يرجى التواصل مع مكتب غيمة لوندري لتفعيل الإيميل الرسمي وكلمة المرور وربطهما برقم هاتفك.',
            'Dar Al-Salam residents receive their official email, password, and linked phone credentials directly from Ghayma Laundry management.',
          )}
        </div>
      </div>
    </PageTransition>
  );
};
