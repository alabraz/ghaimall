import { normalizePhoneDigits } from '../utils/domainRules.ts';

export interface WhatsAppQrSessionState {
  linked: boolean;
  linkedAt: string | null;
  deviceLabel: string;
}

const STORAGE_KEY = 'ghaima_whatsapp_qr_session_v1';

export const DEFAULT_QR_SESSION: WhatsAppQrSessionState = {
  linked: false,
  linkedAt: null,
  deviceLabel: 'متصفح العمل (WhatsApp Web)',
};

export function loadWhatsAppQrSession(): WhatsAppQrSessionState {
  if (typeof window === 'undefined') return DEFAULT_QR_SESSION;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_QR_SESSION;
    const parsed = JSON.parse(raw) as Partial<WhatsAppQrSessionState>;
    return {
      linked: Boolean(parsed.linked),
      linkedAt: typeof parsed.linkedAt === 'string' ? parsed.linkedAt : null,
      deviceLabel:
        typeof parsed.deviceLabel === 'string' && parsed.deviceLabel.trim()
          ? parsed.deviceLabel
          : DEFAULT_QR_SESSION.deviceLabel,
    };
  } catch {
    return DEFAULT_QR_SESSION;
  }
}

export function saveWhatsAppQrSession(next: WhatsAppQrSessionState): WhatsAppQrSessionState {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      window.dispatchEvent(new CustomEvent('ghaima-wa-qr-updated', { detail: next }));
    } catch {
      // Ignore storage quota errors
    }
  }
  return next;
}

export function markWhatsAppQrLinked(deviceLabel?: string): WhatsAppQrSessionState {
  return saveWhatsAppQrSession({
    linked: true,
    linkedAt: new Date().toISOString(),
    deviceLabel: deviceLabel?.trim() || DEFAULT_QR_SESSION.deviceLabel,
  });
}

export function disconnectWhatsAppQrSession(): WhatsAppQrSessionState {
  return saveWhatsAppQrSession({
    ...DEFAULT_QR_SESSION,
    linked: false,
    linkedAt: null,
  });
}

/**
 * Builds the appropriate WhatsApp launch URL:
 * - When QR-linked on desktop WhatsApp Web, routes directly to `https://web.whatsapp.com/send?phone=...&text=...`
 *   so the existing linked session opens the customer chat immediately without QR re-prompt.
 * - Otherwise uses official `https://wa.me/...` deep link.
 */
export function buildWhatsAppDispatchUrl(params: {
  phoneNumber: string;
  message: string;
  qrLinked: boolean;
}): string {
  const digits = normalizePhoneDigits(params.phoneNumber);
  const encodedText = encodeURIComponent(params.message || '');
  if (params.qrLinked) {
    return `https://web.whatsapp.com/send?phone=${digits}&text=${encodedText}`;
  }
  return `https://wa.me/${digits}?text=${encodedText}`;
}
