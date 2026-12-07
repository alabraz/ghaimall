import { desc, eq } from 'drizzle-orm';
import { db } from '../../../src/db/index.ts';
import { whatsappMessages, whatsappWebhookEvents } from '../../../src/db/schema.ts';
import { verifyMetaWebhookSignature } from '../../utils/webhookSignature.ts';
import { getWhatsAppConfig } from './whatsapp.config.ts';
import { renderWhatsAppTemplatePreview } from './whatsapp.templates.ts';
import type { SendWhatsAppInput } from './whatsapp.types.ts';

function normalizeIraqPhoneForWhatsApp(phone: string): string {
  const digits = phone.replace(/[^\d]/g, '');
  if (digits.startsWith('964')) return digits;
  if (digits.startsWith('07')) return `964${digits.slice(1)}`;
  if (digits.startsWith('7')) return `964${digits}`;
  return digits;
}

export async function sendWhatsAppMessage(input: SendWhatsAppInput) {
  const cfg = getWhatsAppConfig();
  const normalizedPhone = normalizeIraqPhoneForWhatsApp(input.phoneNumber);

  let previewText = input.customText?.trim() || '';
  let templateName: string | null = null;

  if (input.messageType === 'template' && input.templateKey) {
    const rendered = renderWhatsAppTemplatePreview(input.templateKey, input.variables);
    previewText = rendered.renderedText;
    templateName = rendered.template.metaTemplateName;
  }

  if (!cfg.isConfigured) {
    const [logged] = await db
      .insert(whatsappMessages)
      .values({
        customerId: input.customerId ?? null,
        orderId: input.orderId ?? null,
        phoneNumber: normalizedPhone,
        messageType: input.messageType,
        templateName,
        payloadPreview: previewText,
        status: 'not_configured',
        errorCode: 'NOT_CONFIGURED',
        errorMessage: `تكامل WhatsApp Business API غير مفعّل. المتغيرات الناقصة: ${cfg.missingFields.join(', ')}`,
        createdByProfileId: input.createdByProfileId ?? null,
      })
      .returning();

    return {
      configured: false,
      dispatched: false,
      status: 'not_configured',
      message: logged,
      missingFields: cfg.missingFields,
    };
  }

  const endpoint = `https://graph.facebook.com/${cfg.graphApiVersion}/${cfg.phoneNumberId}/messages`;
  const payload =
    input.messageType === 'template' && templateName
      ? {
          messaging_product: 'whatsapp',
          to: normalizedPhone,
          type: 'template',
          template: {
            name: templateName,
            language: { code: 'ar' },
          },
        }
      : {
          messaging_product: 'whatsapp',
          to: normalizedPhone,
          type: 'text',
          text: { body: previewText },
        };

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });

    const data = (await response.json()) as {
      messages?: Array<{ id: string }>;
      error?: { code?: number; message?: string };
    };

    if (!response.ok || !data.messages?.[0]?.id) {
      const [failedRow] = await db
        .insert(whatsappMessages)
        .values({
          customerId: input.customerId ?? null,
          orderId: input.orderId ?? null,
          phoneNumber: normalizedPhone,
          messageType: input.messageType,
          templateName,
          payloadPreview: previewText,
          status: 'failed',
          errorCode: String(data.error?.code ?? response.status),
          errorMessage: data.error?.message || 'فشل الإرسال عبر Meta Cloud API',
          createdByProfileId: input.createdByProfileId ?? null,
        })
        .returning();

      return { configured: true, dispatched: false, status: 'failed', message: failedRow };
    }

    const [sentRow] = await db
      .insert(whatsappMessages)
      .values({
        customerId: input.customerId ?? null,
        orderId: input.orderId ?? null,
        phoneNumber: normalizedPhone,
        messageType: input.messageType,
        templateName,
        payloadPreview: previewText,
        providerMessageId: data.messages[0].id,
        status: 'sent',
        sentAt: new Date(),
        createdByProfileId: input.createdByProfileId ?? null,
      })
      .returning();

    return { configured: true, dispatched: true, status: 'sent', message: sentRow };
  } catch (err: unknown) {
    const [errRow] = await db
      .insert(whatsappMessages)
      .values({
        customerId: input.customerId ?? null,
        orderId: input.orderId ?? null,
        phoneNumber: normalizedPhone,
        messageType: input.messageType,
        templateName,
        payloadPreview: previewText,
        status: 'failed',
        errorCode: 'NETWORK_ERROR',
        errorMessage: err instanceof Error ? err.message : 'Network error',
        createdByProfileId: input.createdByProfileId ?? null,
      })
      .returning();
    return { configured: true, dispatched: false, status: 'failed', message: errRow };
  }
}

export async function processWhatsAppWebhook(
  rawBody: Buffer,
  signatureHeader: string | undefined,
  parsedPayload: Record<string, unknown>,
) {
  const cfg = getWhatsAppConfig();
  if (!cfg.appSecret) {
    return { accepted: false, reason: 'WHATSAPP_APP_SECRET_NOT_CONFIGURED' as const };
  }

  const valid = verifyMetaWebhookSignature(rawBody, signatureHeader, cfg.appSecret);
  if (!valid) {
    return { accepted: false, reason: 'INVALID_SIGNATURE' as const };
  }

  const entries = (parsedPayload.entry as Array<Record<string, unknown>>) || [];
  let processedCount = 0;

  for (const entry of entries) {
    const changes = (entry.changes as Array<Record<string, unknown>>) || [];
    for (const change of changes) {
      const value = (change.value as Record<string, unknown>) || {};
      const statuses = (value.statuses as Array<Record<string, unknown>>) || [];

      for (const st of statuses) {
        const providerMsgId = String(st.id || '');
        const statusVal = String(st.status || '');
        const timestampVal = String(st.timestamp || Date.now());
        const eventId = `status:${providerMsgId}:${statusVal}:${timestampVal}`;

        // Idempotent event check
        const existingEvent = await db
          .select({ id: whatsappWebhookEvents.id })
          .from(whatsappWebhookEvents)
          .where(eq(whatsappWebhookEvents.providerEventId, eventId));

        if (existingEvent.length > 0) continue;

        await db.insert(whatsappWebhookEvents).values({
          providerEventId: eventId,
          eventType: `status_${statusVal}`,
          rawPayload: st,
        });

        if (providerMsgId) {
          const updateData: Partial<typeof whatsappMessages.$inferInsert> = {
            status: statusVal,
          };
          if (statusVal === 'delivered') updateData.deliveredAt = new Date();
          if (statusVal === 'read') updateData.readAt = new Date();
          if (statusVal === 'failed') {
            const errors = st.errors as Array<Record<string, unknown>> | undefined;
            updateData.errorCode = errors?.[0]?.code ? String(errors[0].code) : 'DELIVERY_FAILED';
            updateData.errorMessage = errors?.[0]?.title ? String(errors[0].title) : 'Delivery failed';
          }
          await db
            .update(whatsappMessages)
            .set(updateData)
            .where(eq(whatsappMessages.providerMessageId, providerMsgId));
        }
        processedCount += 1;
      }
    }
  }

  return { accepted: true, processedCount };
}

export async function listRecentWhatsAppMessages(limitCount = 50) {
  return db
    .select()
    .from(whatsappMessages)
    .orderBy(desc(whatsappMessages.createdAt))
    .limit(limitCount);
}
