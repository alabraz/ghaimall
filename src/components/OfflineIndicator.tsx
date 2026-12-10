import React, { useEffect, useRef, useState } from 'react';
import { Wifi, WifiOff } from 'lucide-react';
import { useI18n } from '../lib/i18n.tsx';

export const OfflineIndicator: React.FC = () => {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [justRestored, setJustRestored] = useState(false);
  const wasOfflineRef = useRef(false);
  const { t } = useI18n();

  useEffect(() => {
    const onOnline = () => {
      setIsOnline(true);
      if (wasOfflineRef.current) {
        wasOfflineRef.current = false;
        setJustRestored(true);
      }
    };
    const onOffline = () => {
      wasOfflineRef.current = true;
      setIsOnline(false);
      setJustRestored(false);
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  useEffect(() => {
    if (!justRestored) return;
    const timer = window.setTimeout(() => setJustRestored(false), 3500);
    return () => window.clearTimeout(timer);
  }, [justRestored]);

  if (isOnline && !justRestored) return null;

  if (justRestored) {
    return (
      <div
        role="status"
        className="fixed bottom-4 start-4 z-50 flex items-center gap-2 rounded-xl border border-emerald-300 bg-emerald-50 px-3.5 py-2 text-xs font-medium text-emerald-900 shadow-lg"
      >
        <Wifi className="h-4 w-4 text-emerald-700" />
        <span>{t('تمت استعادة الاتصال بالإنترنت بنجاح', 'Internet connection restored')}</span>
      </div>
    );
  }

  return (
    <div
      role="status"
      className="fixed bottom-4 start-4 z-50 flex items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-medium text-amber-900 shadow-lg"
    >
      <WifiOff className="h-4 w-4 text-amber-700" />
      <span>
        {t(
          'أنت غير متصل بالإنترنت — تتطلب الطلبات والبيانات اتصالاً بالشبكة',
          'Offline Mode — Network required for live orders',
        )}
      </span>
    </div>
  );
};
