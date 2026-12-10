import React, { useState } from 'react';
import { CheckCircle2, Download, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall.ts';
import { useI18n } from '../lib/i18n.tsx';
import { useSiteSettings } from '../lib/siteSettingsContext.tsx';

export const PWAInstallButton: React.FC<{
  variant?: 'compact' | 'button' | 'primary';
  showInstalledBadge?: boolean;
}> = ({ variant = 'button', showInstalledBadge = false }) => {
  const { isInstallable, isInstalled, platform, install } = usePWAInstall();
  const { pwaConfig } = useSiteSettings();
  const { t, locale } = useI18n();
  const [showGuide, setShowGuide] = useState(false);

  if (!pwaConfig.showInstallButton) {
    return null;
  }

  if (isInstalled) {
    if (!showInstalledBadge) return null;
    return (
      <span className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800 whitespace-nowrap shrink-0">
        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
        <span>{t('التطبيق مثبت على جهازك', 'App Installed')}</span>
      </span>
    );
  }

  const handleClick = async () => {
    if (isInstallable) {
      await install();
    } else {
      setShowGuide(true);
    }
  };

  const buttonClass =
    variant === 'compact'
      ? 'inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:border-blue-600 hover:text-blue-700 transition-colors whitespace-nowrap shrink-0'
      : variant === 'primary'
        ? 'inline-flex items-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-5 py-3.5 text-sm font-semibold text-blue-800 hover:bg-blue-100 transition-colors whitespace-nowrap shrink-0'
        : 'inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-800 hover:border-blue-600 hover:text-blue-700 transition-colors whitespace-nowrap shrink-0';

  return (
    <>
      <button type="button" onClick={handleClick} className={buttonClass}>
        <Download className="h-4 w-4 text-blue-600" />
        <span>{t('تثبيت تطبيق غيمة', 'Install Ghaima App')}</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-install-guide-title"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2.5 font-semibold text-slate-900">
                <img
                  src={pwaConfig.iconUrl || '/pwa-192x192.png'}
                  alt={pwaConfig.appName}
                  className="h-8 w-8 rounded-lg border border-slate-200 object-cover"
                />
                <span id="pwa-install-guide-title">
                  {t('تثبيت تطبيق غيمة لوندري', 'Install Ghaima Laundry App')}
                </span>
              </div>
              <button
                type="button"
                aria-label={t('إغلاق', 'Close')}
                onClick={() => setShowGuide(false)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-3 text-sm leading-relaxed text-slate-600">
              {platform === 'ios_safari' && (
                <>
                  <div className="flex items-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-900">
                    <Share className="h-4 w-4 text-blue-700 shrink-0" />
                    <span>
                      {t(
                        'تثبيت مباشر عبر متصفح Safari على iPhone / iPad:',
                        'Direct Safari installation on iPhone / iPad:',
                      )}
                    </span>
                  </div>
                  <ol className="list-decimal space-y-2 ps-5 text-slate-700">
                    <li>{t('افتح الموقع من متصفح Safari.', 'Open this site in Safari.')}</li>
                    <li>
                      {t(
                        'اضغط على أيقونة المشاركة (Share) أسفل أو أعلى الشاشة.',
                        'Tap the Share icon in the Safari toolbar.',
                      )}
                    </li>
                    <li>
                      {t(
                        'مرّر للأسفل واختر "إضافة إلى الشاشة الرئيسية" (Add to Home Screen).',
                        'Scroll down and select "Add to Home Screen".',
                      )}
                    </li>
                    <li>
                      {t(
                        'اضغط "إضافة" ليظهر تطبيق غيمة على الشاشة الرئيسية.',
                        'Tap "Add" to place Ghaima Laundry on your Home Screen.',
                      )}
                    </li>
                  </ol>
                  <p className="rounded-xl bg-slate-50 p-3 text-xs text-slate-600">
                    {locale === 'ar' ? pwaConfig.iosInstructionsAr : pwaConfig.iosInstructionsEn}
                  </p>
                  <p className="text-xs font-medium text-amber-800">
                    {t(
                      'ملاحظة iOS: تفعيل إشعارات الدفع الفورية (Web Push) يتطلب فتح التطبيق من أيقونة الشاشة الرئيسية بعد إضافته.',
                      'iOS note: Push notifications require launching the app from your Home Screen icon after adding it.',
                    )}
                  </p>
                </>
              )}

              {platform === 'ios_other' && (
                <>
                  <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-semibold text-amber-900">
                    {t(
                      'أنت تتصفح من متصفح آخر داخل iOS؛ يدعم نظام iOS التثبيت كتطبيق مستقل عبر متصفح Safari فقط.',
                      'You are using a non-Safari browser on iOS. Apple iOS requires Safari to install web apps to your Home Screen.',
                    )}
                  </div>
                  <ol className="list-decimal space-y-2 ps-5 text-slate-700">
                    <li>{t('انسخ رابط الموقع وافتحه داخل متصفح Safari.', 'Copy the link and open it in Safari.')}</li>
                    <li>{t('اضغط على زر المشاركة (Share) ← إضافة إلى الشاشة الرئيسية.', 'Tap Share → Add to Home Screen.')}</li>
                  </ol>
                </>
              )}

              {platform === 'android' && (
                <>
                  <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-900">
                    <Smartphone className="h-4 w-4 text-emerald-700 shrink-0" />
                    <span>{t('تثبيت مباشر على أجهزة Android:', 'Direct install on Android:')}</span>
                  </div>
                  <ol className="list-decimal space-y-2 ps-5 text-slate-700">
                    <li>
                      {t(
                        'افتح قائمة متصفح Chrome (⋮) في الزاوية العلوية.',
                        'Open Chrome browser menu (⋮) in the top corner.',
                      )}
                    </li>
                    <li>
                      {t(
                        'اختر "تثبيت التطبيق" أو "إضافة إلى الشاشة الرئيسية" ثم أكد التثبيت.',
                        'Tap "Install app" or "Add to Home screen" and confirm.',
                      )}
                    </li>
                  </ol>
                </>
              )}

              {(platform === 'desktop_chromium' || platform === 'unsupported') && (
                <>
                  <p>
                    {platform === 'desktop_chromium'
                      ? t(
                          'اضغط على أيقونة التثبيت في شريط العنوان أعلى متصفح Chrome أو Edge لتشغيل غيمة كتطبيق مستقل على سطح المكتب.',
                          'Click the install icon in Chrome/Edge address bar to install Ghaima Laundry as a standalone desktop app.',
                        )
                      : t(
                          'المتصفح الحالي لا يدعم نافذة التثبيت التلقائية؛ يمكنك استخدام Chrome أو Edge على أندرويد والكمبيوتر أو Safari على آيفون.',
                          'This browser does not support automatic PWA install prompts. Use Chrome/Edge on Android/Desktop or Safari on iOS.',
                        )}
                  </p>
                </>
              )}

              <p className="border-t border-slate-100 pt-3 text-xs text-slate-500">
                {t(
                  'تثبيت مباشر عبر الويب بدون الحاجة إلى Google Play أو App Store. لا يتم تخزين بيانات العملاء الحساسة في ذاكرة التصفح العامة.',
                  'Direct web installation without Google Play or App Store. Sensitive customer data is never cached publicly.',
                )}
              </p>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
