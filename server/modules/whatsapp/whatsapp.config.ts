export interface WhatsAppConfig {
  accessToken: string;
  phoneNumberId: string;
  businessAccountId: string;
  verifyToken: string;
  appSecret: string;
  graphApiVersion: string;
  isConfigured: boolean;
  missingFields: string[];
}

export function getWhatsAppConfig(): WhatsAppConfig {
  const accessToken = process.env.WHATSAPP_ACCESS_TOKEN?.trim() || '';
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim() || '';
  const businessAccountId = process.env.WHATSAPP_BUSINESS_ACCOUNT_ID?.trim() || '';
  const verifyToken = process.env.WHATSAPP_VERIFY_TOKEN?.trim() || '';
  const appSecret = process.env.WHATSAPP_APP_SECRET?.trim() || '';

  const missingFields: string[] = [];
  if (!accessToken) missingFields.push('WHATSAPP_ACCESS_TOKEN');
  if (!phoneNumberId) missingFields.push('WHATSAPP_PHONE_NUMBER_ID');
  if (!businessAccountId) missingFields.push('WHATSAPP_BUSINESS_ACCOUNT_ID');
  if (!verifyToken) missingFields.push('WHATSAPP_VERIFY_TOKEN');
  if (!appSecret) missingFields.push('WHATSAPP_APP_SECRET');

  return {
    accessToken,
    phoneNumberId,
    businessAccountId,
    verifyToken,
    appSecret,
    graphApiVersion: 'v21.0',
    isConfigured: Boolean(accessToken && phoneNumberId),
    missingFields,
  };
}
