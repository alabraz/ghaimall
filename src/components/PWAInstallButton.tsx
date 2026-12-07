import React, { useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall.ts';
import { useI18n } from '../lib/i18n.tsx';

export const PWAInstallButton: React.FC<{ variant?: 'compact' | 'button' }> = ({
  variant = 'button',
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const { t } = useI18n();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) return null;

  const handleClick = async () => {
    if (isInstallable) {
      await install();
    } else {
      setShowGuide(true);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className={
          variant === 'compact'
            ? 'inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:border-blue-600 hover:text-blue-700 transition-colors whitespace-nowrap shrink-0'
            : 'inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-800 hover:border-blue-600 hover:text-blue-700 transition-colors whitespace-nowrap shrink-0'
        }
      >
        <Download className="h-4 w-4 text-blue-600" />
        <span>{t('تثبيت التطبيق', 'Install App')}</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2 font-semibold text-slate-900">
                <Smartphone className="h-5 w-5 text-blue-600" />
                <span>{t('تثبيت غيمة لوندري على هاتفك', 'Install Ghayma on Your Device')}</span>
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
              {isIOS ? (
                <>
                  <p>{t('على أجهزة iPhone وiPad عبر متصفح Safari:', 'On iPhone & iPad using Safari:')}</p>
                  <ol className="list-decimal space-y-1.5 ps-5 text-slate-700">
                    <li>{t('اضغط على زر المشاركة (Share) في شريط المتصفح السفلي.', 'Tap the Share icon in the Safari toolbar.')}</li>
                    <li>{t('اختر "إضافة إلى الشاشة الرئيسية" (Add to Home Screen).', 'Scroll down and tap "Add to Home Screen".')}</li>
                    <li>{t('اضغط "إضافة" لتشغيل غيمة كتطبيق ويب مستقل.', 'Tap "Add" to launch Ghayma from your home screen.')}</li>
                  </ol>
                </>
              ) : (
                <>
                  <p>{t('على أجهزة Android أو الكمبيوتر:', 'On Android or Desktop Chrome/Edge:')}</p>
                  <ol className="list-decimal space-y-1.5 ps-5 text-slate-700">
                    <li>{t('افتح قائمة المتصفح (⋮) في الزاوية العلوية.', 'Open the browser menu (⋮) in the top corner.')}</li>
                    <li>{t('اختر "تثبيت التطبيق" أو "إضافة إلى الشاشة الرئيسية".', 'Select "Install app" or "Add to Home screen".')}</li>
                  </ol>
                </>
              )}
              <p className="border-t border-slate-100 pt-3 text-xs text-slate-500">
                {t(
                  'تطبيق ويب تقدمي (PWA): لا يتم تخزين صور العملاء أو بياناتك المالية في ذاكرة التخزين المؤقت العامة.',
                  'Progressive Web App (PWA): customer photos and financial records are never stored in public cache.',
                )}
              </p>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
