import type { WhatsAppTemplateDefinition, WhatsAppTemplateKey } from './whatsapp.types.ts';

export const WHATSAPP_TEMPLATES: WhatsAppTemplateDefinition[] = [
  {
    key: 'order_created',
    metaTemplateName: 'ghaima_order_created_ar',
    titleAr: '1. تأكيد إنشاء الطلب',
    bodyPreviewAr:
      'مرحباً {{customerName}}، تم تسجيل طلبك رقم {{orderNumber}} في غيمة لوندري (مجمع دار السلام - بناية {{buildingCode}} شقة {{apartmentNumber}}). المبلغ الإجمالي: {{amountIqd}}.',
    variables: ['customerName', 'orderNumber', 'buildingCode', 'apartmentNumber', 'amountIqd'],
  },
  {
    key: 'clothes_received',
    metaTemplateName: 'ghaima_clothes_received_ar',
    titleAr: '2. تأكيد استلام الملابس',
    bodyPreviewAr:
      'أهلاً {{customerName}}، تم استلام ملابسك وتوثيق حالتها بالصور للطلب {{orderNumber}} بنجاح.',
    variables: ['customerName', 'orderNumber'],
  },
  {
    key: 'processing_started',
    metaTemplateName: 'ghaima_processing_started_ar',
    titleAr: '3. إشعار بدء العمل',
    bodyPreviewAr:
      'بدأت عمليات الغسيل والمعالجة للطلب رقم {{orderNumber}} وفق مواصفات القماش المعتمدة في غيمة لوندري.',
    variables: ['orderNumber'],
  },
  {
    key: 'cleaning_completed',
    metaTemplateName: 'ghaima_cleaning_completed_ar',
    titleAr: '4. إشعار اكتمال التنظيف',
    bodyPreviewAr:
      'اكتمل تنظيف وكوي قطع الطلب {{orderNumber}}، وهو الآن متجه لمرحلة فحص الجودة.',
    variables: ['orderNumber'],
  },
  {
    key: 'quality_passed',
    metaTemplateName: 'ghaima_quality_passed_ar',
    titleAr: '5. إشعار اجتياز فحص الجودة',
    bodyPreviewAr:
      'اجتاز طلبك {{orderNumber}} فحص الجودة والتغليف الفاخر في غيمة لوندري بنجاح.',
    variables: ['orderNumber'],
  },
  {
    key: 'order_ready',
    metaTemplateName: 'ghaima_order_ready_ar',
    titleAr: '6. إشعار جاهزية الطلب',
    bodyPreviewAr:
      'مرحباً {{customerName}}، طلبك {{orderNumber}} جاهز الآن للتسليم. موعد التسليم المتوقع: {{deliveryDate}}.',
    variables: ['customerName', 'orderNumber', 'deliveryDate'],
  },
  {
    key: 'out_for_delivery',
    metaTemplateName: 'ghaima_out_for_delivery_ar',
    titleAr: '7. إشعار خروج الطلب للتوصيل',
    bodyPreviewAr:
      'مندوب غيمة لوندري في طريقه الآن إلى بناية {{buildingCode}} شقة {{apartmentNumber}} لتسليم الطلب {{orderNumber}}.',
    variables: ['buildingCode', 'apartmentNumber', 'orderNumber'],
  },
  {
    key: 'order_delivered',
    metaTemplateName: 'ghaima_order_delivered_ar',
    titleAr: '8. تأكيد تسليم الطلب',
    bodyPreviewAr:
      'شكراً لاختيارك غيمة لوندري، تم تسليم الطلب {{orderNumber}} بنجاح.',
    variables: ['orderNumber'],
  },
  {
    key: 'payment_received',
    metaTemplateName: 'ghaima_payment_received_ar',
    titleAr: '9. إشعار دفعة مالية',
    bodyPreviewAr:
      'تم استلام دفعة مالية بقيمة {{amountIqd}} للطلب رقم {{orderNumber}} وإصدار وصل قبض إلكتروني.',
    variables: ['amountIqd', 'orderNumber'],
  },
  {
    key: 'balance_due',
    metaTemplateName: 'ghaima_balance_due_ar',
    titleAr: '10. إشعار وجود مبلغ متبقٍ',
    bodyPreviewAr:
      'مرحباً {{customerName}}، يوجد مبلغ متبقٍ بقيمة {{amountIqd}} على الطلب رقم {{orderNumber}}.',
    variables: ['customerName', 'amountIqd', 'orderNumber'],
  },
  {
    key: 'invoice_sent',
    metaTemplateName: 'ghaima_invoice_sent_ar',
    titleAr: '11. إرسال الفاتورة أو الوصل',
    bodyPreviewAr:
      'تفاصيل فاتورة الطلب {{orderNumber}} بقيمة {{amountIqd}} من غيمة لوندري متاحة الآن عبر حسابك.',
    variables: ['orderNumber', 'amountIqd'],
  },
  {
    key: 'service_rating',
    metaTemplateName: 'ghaima_service_rating_ar',
    titleAr: '12. رسالة تقييم الخدمة',
    bodyPreviewAr:
      'عزيزي {{customerName}}، نسعد بتقييمك لتجربتك مع غيمة لوندري حول الطلب {{orderNumber}}.',
    variables: ['customerName', 'orderNumber'],
  },
];

export function renderWhatsAppTemplatePreview(
  key: WhatsAppTemplateKey,
  variables: Record<string, string> = {},
): { template: WhatsAppTemplateDefinition; renderedText: string } {
  const found = WHATSAPP_TEMPLATES.find((t) => t.key === key) ?? WHATSAPP_TEMPLATES[0];
  let rendered = found.bodyPreviewAr;
  for (const [k, v] of Object.entries(variables)) {
    rendered = rendered.replaceAll(`{{${k}}}`, v || '—');
  }
  rendered = rendered.replace(/\{\{[^}]+\}\}/g, '—');
  return { template: found, renderedText: rendered };
}
