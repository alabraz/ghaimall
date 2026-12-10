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
  conversationId?: string;
  customerId?: string;
  orderId?: string;
  phoneNumber: string;
  recipientRole?: 'customer' | 'business';
  senderType?: 'system' | 'staff' | 'auto';
  staffName?: string;
  messageType: 'template' | 'text' | 'document';
  templateKey?: WhatsAppTemplateKey;
  metaTemplateNameOverride?: string;
  variables?: Record<string, string>;
  customText?: string;
  mediaUrl?: string;
  mediaMime?: string;
  windowType?: 'service_window' | 'template' | 'internal_note';
  createdByProfileId?: string;
  eventType?: string;
  idempotencyKey?: string;
  useOutbox?: boolean;
}
