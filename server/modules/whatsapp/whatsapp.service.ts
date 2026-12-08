import { and, desc, eq, type SQL } from 'drizzle-orm';
import { db } from '../../../src/db/index.ts';
import {
  whatsappMessages,
  whatsappSettings,
  whatsappWebhookEvents,
} from '../../../src/db/schema.ts';
import { DEFAULT_MEDIA_RETENTION_HOURS, normalizePhoneDigits } from '../../../src/utils/domainRules.ts';
import { verifyMetaWebhookSignature } from '../../utils/webhookSignature.ts';
import { getWhatsAppConfig } from './whatsapp.config.ts';
import { renderWhatsAppTemplatePreview } from './whatsapp.templates.ts';
import type { SendWhatsAppInput } from './whatsapp.types.ts';

export async function getOrCreateWhatsAppSettings() {
  const existing = await db
    .select()
    .from(whatsappSettings)
    .where(eq(whatsappSettings.settingKey, 'default'))
    .limit(1);

  if (existing[0]) return existing[0];

  const [created] = await db
    .insert(whatsappSettings)
    .values({
      settingKey: 'default',
      autoSendOnReady: true,
      autoSendEvents: {
        order_ready: true,
        order_created: false,
        clothes_received: false,
        order_delivered: false,
      },
      selectedTemplateKey: 'order_ready',
      mediaRetentionHours: DEFAULT_MEDIA_RETENTION_HOURS,
      autoDeleteMediaEnabled: true,
    })
    .onConflictDoNothing({ target: whatsappSettings.settingKey })
    .returning();

  if (created) return created;

  const [retry] = await db
    .select()
    .from(whatsappSettings)
    .where(eq(whatsappSettings.settingKey, 'default'))
    .limit(1);
  return retry;
}

export async function sendWhatsAppMessage(input: SendWhatsAppInput) {
  const cfg = getWhatsAppConfig();
  const normalizedPhone = normalizePhoneDigits(input.phoneNumber);

  // Event-level idempotency check: prevent duplicate messages on repeated clicks or page reloads
  if (input.idempotencyKey) {
    const [existing] = await db
      .select()
      .from(whatsappMessages)
      .where(eq(whatsappMessages.idempotencyKey, input.idempotencyKey))
      .limit(1);
    if (existing) {
      return {
        configured: cfg.isConfigured,
        dispatched: false,
        deduplicated: true,
        status: existing.status,
        message: existing,
        missingFields: cfg.missingFields,
      };
    }
  }

  let previewText = input.customText?.trim() || '';
  let templateName: string | null = null;

  if (input.messageType === 'template' && input.templateKey) {
    const rendered = renderWhatsAppTemplatePreview(input.templateKey, input.variables);
    previewText = input.customText?.trim() || rendered.renderedText;
    templateName = rendered.template.metaTemplateName;
  }

  if (input.channelMode === 'whatsapp_web_qr' || !cfg.isConfigured) {
    const isQrLinkedSend = input.channelMode === 'whatsapp_web_qr';
    try {
      const [logged] = await db
        .insert(whatsappMessages)
        .values({
          customerId: input.customerId ?? null,
          orderId: input.orderId ?? null,
          direction: 'outbound',
          eventType: input.eventType ?? (isQrLinkedSend ? 'whatsapp_web_qr' : null),
          idempotencyKey: input.idempotencyKey ?? null,
          phoneNumber: normalizedPhone,
          messageType: input.messageType,
          templateName,
          payloadPreview: previewText,
          status: isQrLinkedSend ? 'sent_via_whatsapp_web' : 'not_configured',
          sentAt: isQrLinkedSend ? new Date() : null,
          errorCode: isQrLinkedSend ? null : 'NOT_CONFIGURED',
          errorMessage: isQrLinkedSend
            ? null
            : `WhatsApp API: Not Configured. المتغيرات الناقصة: ${cfg.missingFields.join(', ')}`,
          createdByProfileId: input.createdByProfileId ?? null,
        })
        .returning();

      return {
        configured: cfg.isConfigured,
        dispatched: isQrLinkedSend,
        deduplicated: false,
        channelMode: isQrLinkedSend ? ('whatsapp_web_qr' as const) : ('unconfigured' as const),
        status: logged.status,
        message: logged,
        missingFields: cfg.missingFields,
      };
    } catch (err: unknown) {
      if (input.idempotencyKey) {
        const [dup] = await db
          .select()
          .from(whatsappMessages)
          .where(eq(whatsappMessages.idempotencyKey, input.idempotencyKey))
          .limit(1);
        if (dup) {
          return {
            configured: cfg.isConfigured,
            dispatched: dup.status === 'sent_via_whatsapp_web' || dup.status === 'sent',
            deduplicated: true,
            status: dup.status,
            message: dup,
            missingFields: cfg.missingFields,
          };
        }
      }
      throw err;
    }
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
          direction: 'outbound',
          eventType: input.eventType ?? null,
          idempotencyKey: input.idempotencyKey ?? null,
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

      return {
        configured: true,
        dispatched: false,
        deduplicated: false,
        status: 'failed',
        message: failedRow,
      };
    }

    const [sentRow] = await db
      .insert(whatsappMessages)
      .values({
        customerId: input.customerId ?? null,
        orderId: input.orderId ?? null,
        direction: 'outbound',
        eventType: input.eventType ?? null,
        idempotencyKey: input.idempotencyKey ?? null,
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

    return {
      configured: true,
      dispatched: true,
      deduplicated: false,
      status: 'sent',
      message: sentRow,
    };
  } catch (err: unknown) {
    const [errRow] = await db
      .insert(whatsappMessages)
      .values({
        customerId: input.customerId ?? null,
        orderId: input.orderId ?? null,
        direction: 'outbound',
        eventType: input.eventType ?? null,
        idempotencyKey: input.idempotencyKey ?? null,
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
    return {
      configured: true,
      dispatched: false,
      deduplicated: false,
      status: 'failed',
      message: errRow,
    };
  }
}

export async function processWhatsAppWebhook(
  rawBody: Buffer,
  signatureHeader: string | undefined,
  parsedPayload: Record<string, unknown>,
  overrideAppSecret?: string,
) {
  const cfg = getWhatsAppConfig();
  const effectiveSecret = overrideAppSecret ?? cfg.appSecret;
  if (!effectiveSecret) {
    return { accepted: false, reason: 'WHATSAPP_APP_SECRET_NOT_CONFIGURED' as const };
  }

  const valid = verifyMetaWebhookSignature(rawBody, signatureHeader, effectiveSecret);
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
      const inboundMessages = (value.messages as Array<Record<string, unknown>>) || [];

      for (const st of statuses) {
        const providerMsgId = String(st.id || '');
        const statusVal = String(st.status || '');
        const timestampVal = String(st.timestamp || Date.now());
        const eventId = `status:${providerMsgId}:${statusVal}:${timestampVal}`;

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

      for (const msg of inboundMessages) {
        const providerMsgId = String(msg.id || '');
        const fromPhone = normalizePhoneDigits(String(msg.from || ''));
        const msgType = String(msg.type || 'text');
        const eventId = `inbound:${providerMsgId || `${fromPhone}:${msg.timestamp || Date.now()}`}`;

        const existingEvent = await db
          .select({ id: whatsappWebhookEvents.id })
          .from(whatsappWebhookEvents)
          .where(eq(whatsappWebhookEvents.providerEventId, eventId));

        if (existingEvent.length > 0) continue;

        await db.insert(whatsappWebhookEvents).values({
          providerEventId: eventId,
          eventType: `inbound_${msgType}`,
          rawPayload: msg,
        });

        const textObj = msg.text as Record<string, unknown> | undefined;
        const previewBody =
          typeof textObj?.body === 'string'
            ? textObj.body
            : `[رسالة واردة من نوع ${msgType}]`;

        await db.insert(whatsappMessages).values({
          direction: 'inbound',
          eventType: 'inbound_webhook',
          idempotencyKey: providerMsgId ? `inbound:${providerMsgId}` : null,
          phoneNumber: fromPhone || 'unknown',
          messageType: msgType === 'document' ? 'document' : 'text',
          payloadPreview: previewBody,
          providerMessageId: providerMsgId || null,
          status: 'received',
          deliveredAt: new Date(),
        });

        processedCount += 1;
      }
    }
  }

  return { accepted: true, processedCount };
}

export async function listRecentWhatsAppMessages(
  limitCount = 50,
  filters?: { orderId?: string; customerId?: string; phoneNumber?: string },
) {
  const conditions: SQL[] = [];
  if (filters?.orderId) {
    conditions.push(eq(whatsappMessages.orderId, filters.orderId));
  }
  if (filters?.customerId) {
    conditions.push(eq(whatsappMessages.customerId, filters.customerId));
  }
  if (filters?.phoneNumber) {
    const normalized = normalizePhoneDigits(filters.phoneNumber);
    if (normalized) {
      conditions.push(eq(whatsappMessages.phoneNumber, normalized));
    }
  }

  const query = db.select().from(whatsappMessages);
  const filtered =
    conditions.length === 1
      ? query.where(conditions[0])
      : conditions.length > 1
        ? query.where(and(...conditions))
        : query;

  return filtered.orderBy(desc(whatsappMessages.createdAt)).limit(limitCount);
}
