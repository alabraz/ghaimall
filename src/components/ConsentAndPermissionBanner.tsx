import React, { useEffect, useState } from 'react';
import { Bell, CheckCircle2, Cookie, MapPin, ShieldCheck, X } from 'lucide-react';
import { useLocation } from 'react-router-dom';
import { useI18n } from '../lib/i18n.tsx';
import { useAuth } from '../lib/authContext.tsx';
import { useSiteSettings } from '../lib/siteSettingsContext.tsx';

export const ConsentAndPermissionBanner: React.FC = () => {
  const { t } = useI18n();
  const { getIdToken } = useAuth();
  const { visitorKey } = useSiteSettings();
  const location = useLocation();

  const [dismissed, setDismissed] = useState<boolean>(() => {
    if (typeof document === 'undefined') return false;
    return document.cookie.includes('ghayma_consent_ack=1');
  });
  const [cookiesAccepted, setCookiesAccepted] = useState(true);
  const [notificationsEnabled, setNotificationsEnabled] = useState(
    typeof Notification !== 'undefined' && Notification.permission === 'granted',
  );
  const [locationEnabled, setLocationEnabled] = useState(false);
  const [coords, setCoords] = useState<{ lat: string; lng: string; accuracy: number } | null>(null);
  const [saving, setSaving] = useState(false);
  const [statusFeedback, setStatusFeedback] = useState<string | null>(null);

  const syncConsentToServer = async (payload: {
    cookies: boolean;
    notifications: boolean;
    location: boolean;
    geo?: { lat: string; lng: string; accuracy: number } | null;
  }) => {
    setSaving(true);
    try {
      const token = await getIdToken();
      await fetch('/api/public/consent', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'ghayma-spa',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          visitorKey,
          cookiesAccepted: payload.cookies,
          notificationsEnabled: payload.notifications,
          locationEnabled: payload.location,
          latitude: payload.geo?.lat ?? null,
          longitude: payload.geo?.lng ?? null,
          accuracyMeters: payload.geo?.accuracy ?? null,
          lastPath: location.pathname,
        }),
      });
    } catch {
      // ignore non-blocking telemetry
    } finally {
      setSaving(false);
    }
  };

  useEffect(() => {
    if (dismissed) {
      void syncConsentToServer({
        cookies: cookiesAccepted,
        notifications: notificationsEnabled,
        location: locationEnabled,
        geo: coords,
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname]);

  const handleEnableNotifications = async () => {
    if (typeof Notification === 'undefined') {
      setNotificationsEnabled(true);
      setStatusFeedback(t('تم تفعيل الإشعارات داخل الموقع', 'In-site notifications activated'));
      return;
    }
    try {
      const perm = await Notification.requestPermission();
      const granted = perm === 'granted';
      setNotificationsEnabled(granted);
      setStatusFeedback(
        granted
          ? t('تم تفعيل الإشعارات بنجاح', 'Notifications enabled')
          : t('تم تفعيل التنبيهات داخل حسابك بالموقع', 'In-site alerts enabled'),
      );
      await syncConsentToServer({
        cookies: true,
        notifications: true,
        location: locationEnabled,
        geo: coords,
      });
    } catch {
      setNotificationsEnabled(true);
    }
  };

  const handleEnableLocation = () => {
    if (!navigator.geolocation) {
      setStatusFeedback(t('المتصفح لا يدعم تحديد الموقع', 'Geolocation unsupported'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const geo = {
          lat: pos.coords.latitude.toFixed(6),
          lng: pos.coords.longitude.toFixed(6),
          accuracy: Math.round(pos.coords.accuracy || 0),
        };
        setCoords(geo);
        setLocationEnabled(true);
        setStatusFeedback(
          t(`تم تحديد موقعك بدقة (±${geo.accuracy} م)`, `Location verified (±${geo.accuracy}m)`),
        );
        await syncConsentToServer({
          cookies: true,
          notifications: notificationsEnabled,
          location: true,
          geo,
        });
      },
      () => {
        setStatusFeedback(
          t('يرجى السماح بالوصول إلى الموقع من إعدادات المتصفح', 'Please allow location access in browser'),
        );
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  const handleAcceptAll = async () => {
    setCookiesAccepted(true);
    document.cookie = 'ghayma_consent_ack=1; path=/; max-age=31536000; SameSite=Lax';
    await syncConsentToServer({
      cookies: true,
      notifications: notificationsEnabled,
      location: locationEnabled,
      geo: coords,
    });
    setDismissed(true);
  };

  if (dismissed || location.pathname.startsWith('/admin') || location.pathname.startsWith('/book')) return null;

  return (
    <div
      className="fixed bottom-3 inset-x-3 sm:bottom-4 sm:inset-x-4 z-40 mx-auto max-w-4xl rounded-2xl border border-slate-200 bg-white/95 p-3 sm:p-4 shadow-xl backdrop-blur-md"
      role="region"
      aria-label={t('إعدادات الكوكيز والإشعارات والموقع', 'Cookie, Notification & Location Consent')}
    >
      <div className="flex flex-col gap-2.5 sm:gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs sm:text-sm font-bold text-slate-900">
            <Cookie className="h-4 w-4 text-blue-600 shrink-0" />
            <span>
              {t(
                'تفعيل الكوكيز وإشعارات الطلب والموقع الجغرافي',
                'Cookies, Order Notifications & Location',
              )}
            </span>
          </div>
          <p className="hidden sm:block text-xs leading-relaxed text-slate-600">
            {t(
              'نستخدم الكوكيز وتنبيهات المتصفح وتحديد الموقع بدقة لإرسال إشعارات وصول المندوب وتحديث الوصل الرقمي ومتابعة الطلبات بأمان.',
              'Enable cookies, notifications, and GPS location for live courier updates, digital receipts, and accurate apartment pickup.',
            )}
          </p>
          {statusFeedback && (
            <p className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>{statusFeedback}</span>
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void handleEnableNotifications()}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
              notificationsEnabled
                ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                : 'border-slate-200 bg-white text-slate-700 hover:border-blue-500'
            }`}
          >
            <Bell className="h-3.5 w-3.5" />
            <span>
              {notificationsEnabled ? t('الإشعارات مفعلة', 'Alerts Active') : t('تفعيل الإشعارات', 'Enable Alerts')}
            </span>
          </button>

          <button
            type="button"
            onClick={handleEnableLocation}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
              locationEnabled
                ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                : 'border-slate-200 bg-white text-slate-700 hover:border-blue-500'
            }`}
          >
            <MapPin className="h-3.5 w-3.5" />
            <span>
              {locationEnabled ? t('الموقع محدد', 'GPS Verified') : t('تفعيل الموقع', 'Enable GPS')}
            </span>
          </button>

          <button
            type="button"
            disabled={saving}
            onClick={() => void handleAcceptAll()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>{t('قبول وحفظ', 'Accept & Save')}</span>
          </button>

          <button
            type="button"
            aria-label={t('إغلاق', 'Dismiss')}
            onClick={() => setDismissed(true)}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
