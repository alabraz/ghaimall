export interface PushCapabilityState {
  supported: boolean;
  permission: NotificationPermission | 'unsupported';
  hasLocalSubscription: boolean;
  localEndpoint: string | null;
}

export interface ServerPushConfig {
  configured: boolean;
  vapidPublicKey: string | null;
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export async function fetchServerPushConfig(): Promise<ServerPushConfig> {
  try {
    const res = await fetch('/api/public/push-config', { credentials: 'include' });
    if (!res.ok) return { configured: false, vapidPublicKey: null };
    const data = await res.json();
    return {
      configured: Boolean(data.configured),
      vapidPublicKey: data.vapidPublicKey ?? null,
    };
  } catch {
    return { configured: false, vapidPublicKey: null };
  }
}

export async function getPushCapabilityState(): Promise<PushCapabilityState> {
  if (
    typeof window === 'undefined' ||
    !('Notification' in window) ||
    !('serviceWorker' in navigator) ||
    !('PushManager' in window)
  ) {
    return {
      supported: false,
      permission: 'unsupported',
      hasLocalSubscription: false,
      localEndpoint: null,
    };
  }

  let hasLocalSubscription = false;
  let localEndpoint: string | null = null;
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    if (reg) {
      const sub = await reg.pushManager.getSubscription();
      if (sub) {
        hasLocalSubscription = true;
        localEndpoint = sub.endpoint;
      }
    }
  } catch {
    // ignore browser capability read issue
  }

  return {
    supported: true,
    permission: Notification.permission,
    hasLocalSubscription,
    localEndpoint,
  };
}

export async function subscribeToBrowserPush(
  getIdToken: () => Promise<string | null>,
): Promise<{
  ok: boolean;
  reason?: 'unsupported' | 'server_unconfigured' | 'permission_denied' | 'error';
  message: string;
}> {
  const cap = await getPushCapabilityState();
  if (!cap.supported) {
    return {
      ok: false,
      reason: 'unsupported',
      message: 'المتصفح الحالي لا يدعم إشعارات Web Push في الخلفية.',
    };
  }

  const serverCfg = await fetchServerPushConfig();
  if (!serverCfg.configured || !serverCfg.vapidPublicKey) {
    return {
      ok: false,
      reason: 'server_unconfigured',
      message: 'مفاتيح VAPID غير مفعلة على الخادم حالياً؛ الإشعارات الفورية داخل الموقع متاحة ومفعلة.',
    };
  }

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    return {
      ok: false,
      reason: 'permission_denied',
      message: 'تم رفض إذن إشعارات المتصفح؛ يمكنك تفعيله من إعدادات المتصفح في أي وقت.',
    };
  }

  try {
    const registration = await navigator.serviceWorker.ready;
    let subscription = await registration.pushManager.getSubscription();
    if (!subscription) {
      const applicationServerKey = urlBase64ToUint8Array(serverCfg.vapidPublicKey);
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: applicationServerKey.buffer as ArrayBuffer,
      });
    }

    const subJson = subscription.toJSON();
    if (!subJson.endpoint || !subJson.keys?.p256dh || !subJson.keys?.auth) {
      return {
        ok: false,
        reason: 'error',
        message: 'تعذر قراءة مفاتيح اشتراك المتصفح.',
      };
    }

    const token = await getIdToken();
    const res = await fetch('/api/portal/push-subscriptions', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'ghayma-spa',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({
        endpoint: subJson.endpoint,
        p256dh: subJson.keys.p256dh,
        auth: subJson.keys.auth,
        userAgent: navigator.userAgent,
      }),
    });

    if (!res.ok) {
      return {
        ok: false,
        reason: 'error',
        message: 'تعذر حفظ اشتراك Web Push في الخادم.',
      };
    }

    return {
      ok: true,
      message: 'تم تفعيل إشعارات المتصفح (Web Push) بنجاح.',
    };
  } catch {
    return {
      ok: false,
      reason: 'error',
      message: 'حدث خطأ أثناء تسجيل اشتراك إشعارات المتصفح.',
    };
  }
}

export async function unsubscribeFromBrowserPush(
  getIdToken: () => Promise<string | null>,
): Promise<boolean> {
  try {
    if (!('serviceWorker' in navigator)) return false;
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = reg ? await reg.pushManager.getSubscription() : null;
    if (sub) {
      const token = await getIdToken();
      await fetch('/api/portal/push-subscriptions', {
        method: 'DELETE',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'ghayma-spa',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ endpoint: sub.endpoint }),
      });
      await sub.unsubscribe();
    }
    return true;
  } catch {
    return false;
  }
}
