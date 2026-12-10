import { BUSINESS_WHATSAPP_LOCAL, normalizePhoneDigits } from '../../../src/utils/domainRules.ts';

export interface WhatsAppConfig {
  accessToken: string;
  phoneNumberId: string;
  businessAccountId: string;
  verifyToken: string;
  appSecret: string;
  webhookSecret: string;
  metaAppId: string;
  metaAppSecret: string;
  metaConfigId: string;
  businessPhoneLocal: string;
  businessPhoneIntl: string;
  graphApiVersion: string;
  isConfigured: boolean;
  hasEmbeddedSignupConfig: boolean;
  missingFields: string[];
  missingEmbeddedSignupFields: string[];
}

export function getWhatsAppConfig(): WhatsAppConfig {
  const accessToken = process.env.WHATSAPP_ACCESS_TOKEN?.trim() || '';
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim() || '';
  const businessAccountId = process.env.WHATSAPP_BUSINESS_ACCOUNT_ID?.trim() || '';
  const verifyToken = process.env.WHATSAPP_VERIFY_TOKEN?.trim() || '';
  const appSecret = process.env.WHATSAPP_APP_SECRET?.trim() || '';
  const webhookSecret = process.env.WHATSAPP_WEBHOOK_SECRET?.trim() || appSecret;
  const metaAppId = process.env.META_APP_ID?.trim() || '';
  const metaAppSecret = process.env.META_APP_SECRET?.trim() || appSecret;
  const metaConfigId = process.env.META_CONFIG_ID?.trim() || '';
  const businessPhoneLocal = process.env.BUSINESS_WHATSAPP_NUMBER?.trim() || BUSINESS_WHATSAPP_LOCAL;
  const businessPhoneIntl = normalizePhoneDigits(businessPhoneLocal);
  const graphApiVersion = process.env.WHATSAPP_API_VERSION?.trim() || 'v21.0';

  const missingFields: string[] = [];
  if (!accessToken) missingFields.push('WHATSAPP_ACCESS_TOKEN');
  if (!phoneNumberId) missingFields.push('WHATSAPP_PHONE_NUMBER_ID');
  if (!businessAccountId) missingFields.push('WHATSAPP_BUSINESS_ACCOUNT_ID');
  if (!verifyToken) missingFields.push('WHATSAPP_VERIFY_TOKEN');
  if (!webhookSecret) missingFields.push('WHATSAPP_WEBHOOK_SECRET');

  const missingEmbeddedSignupFields: string[] = [];
  if (!metaAppId) missingEmbeddedSignupFields.push('META_APP_ID');
  if (!metaAppSecret) missingEmbeddedSignupFields.push('META_APP_SECRET');
  if (!metaConfigId) missingEmbeddedSignupFields.push('META_CONFIG_ID');

  return {
    accessToken,
    phoneNumberId,
    businessAccountId,
    verifyToken,
    appSecret,
    webhookSecret,
    metaAppId,
    metaAppSecret,
    metaConfigId,
    businessPhoneLocal,
    businessPhoneIntl,
    graphApiVersion,
    isConfigured: Boolean(accessToken && phoneNumberId),
    hasEmbeddedSignupConfig: Boolean(metaAppId && metaAppSecret && metaConfigId),
    missingFields,
    missingEmbeddedSignupFields,
  };
}
