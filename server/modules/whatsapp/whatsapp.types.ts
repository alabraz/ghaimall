export type WhatsAppTemplateKey =
  | 'order_created'
  | 'clothes_received'
  | 'processing_started'
  | 'cleaning_completed'
  | 'quality_passed'
  | 'order_ready'
  | 'out_for_delivery'
  | 'order_delivered'
  | 'payment_received'
  | 'balance_due'
  | 'invoice_sent'
  | 'service_rating';

export interface WhatsAppTemplateDefinition {
  key: WhatsAppTemplateKey;
  metaTemplateName: string;
  titleAr: string;
  bodyPreviewAr: string;
  variables: string[];
}

export interface SendWhatsAppInput {
  customerId?: string;
  orderId?: string;
  phoneNumber: string;
  messageType: 'template' | 'text' | 'document';
  templateKey?: WhatsAppTemplateKey;
  variables?: Record<string, string>;
  customText?: string;
  createdByProfileId?: string;
  eventType?: string;
  idempotencyKey?: string;
  channelMode?: 'auto' | 'whatsapp_web_qr';
}
