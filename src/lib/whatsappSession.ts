import { buildWaMeUrl } from '../utils/domainRules.ts';

/**
 * Builds an honest, official Click-to-Chat (`https://wa.me/...`) URL.
 * Note: Click-to-Chat opens WhatsApp externally for manual staff dispatch
 * and never logs or simulates automated Cloud API delivery.
 */
export function buildClickToChatUrl(phoneNumber: string, message: string): string {
  return buildWaMeUrl(phoneNumber, message || '');
}
