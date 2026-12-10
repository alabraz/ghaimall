import { and, asc, desc, eq, ilike, lte, or, sql, type SQL } from 'drizzle-orm';
import { db } from '../../../src/db/index.ts';
import {
  customers,
  orders,
  whatsappConnections,
  whatsappConversations,
  whatsappCustomerConsents,
  whatsappMessages,
  whatsappMessageTemplates,
  whatsappOutbox,
  whatsappSettings,
  whatsappWebhookEvents,
} from '../../../src/db/schema.ts';
import {
  buildAdminBookingWhatsAppMessage,
  buildWaMeUrl,
  DEFAULT_MEDIA_RETENTION_HOURS,
  evaluateWhatsAppCoexistenceEligibility,
  isWithinWhatsAppServiceWindow,
  normalizePhoneDigits,
  sanitizeClickToChatAttemptLabel,
} from '../../../src/utils/domainRules.ts';
import { verifyMetaWebhookSignature } from '../../utils/webhookSignature.ts';
import { getWhatsAppConfig } from './whatsapp.config.ts';
import { renderWhatsAppTemplatePreview, WHATSAPP_TEMPLATES } from './whatsapp.templates.ts';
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

export async function getOrCreateWhatsAppConnection() {
  const cfg = getWhatsAppConfig();
  const [existing] = await db
    .select()
    .from(whatsappConnections)
    .where(eq(whatsappConnections.connectionKey, 'default'))
    .limit(1);

  if (existing) return existing;

  const [created] = await db
    .insert(whatsappConnections)
    .values({
      connectionKey: 'default',
      status: cfg.isConfigured ? 'connected' : 'disconnected',
      businessPhoneLocal: cfg.businessPhoneLocal,
      businessPhoneIntl: cfg.businessPhoneIntl,
      businessAccountName: 'غيمة لوندري — Ghayma Laundry',
      wabaId: cfg.businessAccountId || null,
      phoneNumberId: cfg.phoneNumberId || null,
      tokenStatus: cfg.accessToken ? 'env_configured' : 'missing',
      coexistenceEligible: false,
      coexistenceMode: 'not_checked',
    })
    .onConflictDoNothing({ target: whatsappConnections.connectionKey })
    .returning();

  if (created) return created;
  const [retry] = await db
    .select()
    .from(whatsappConnections)
    .where(eq(whatsappConnections.connectionKey, 'default'))
    .limit(1);
  return retry;
}

export async function getWhatsAppConnectionDetails() {
  const cfg = getWhatsAppConfig();
  const conn = await getOrCreateWhatsAppConnection();

  const coexistence = evaluateWhatsAppCoexistenceEligibility({
    metaAppIdSet: Boolean(cfg.metaAppId),
    metaAppSecretSet: Boolean(cfg.metaAppSecret),
    metaConfigIdSet: Boolean(cfg.metaConfigId),
    accessTokenSet: Boolean(cfg.accessToken),
    phoneNumberIdSet: Boolean(cfg.phoneNumberId || conn.phoneNumberId),
    businessPhoneIntl: conn.businessPhoneIntl || cfg.businessPhoneIntl,
  });

  const derivedStatus = cfg.isConfigured
    ? conn.status === 'coexistence_active'
      ? 'coexistence_active'
      : 'connected'
    : cfg.hasEmbeddedSignupConfig
      ? 'ready_to_connect'
      : 'disconnected';

  return {
    connection: {
      id: conn.id,
      status: derivedStatus,
      businessPhoneLocal: conn.businessPhoneLocal || cfg.businessPhoneLocal,
      businessPhoneIntl: conn.businessPhoneIntl || cfg.businessPhoneIntl,
      businessAccountName: conn.businessAccountName,
      wabaId: conn.wabaId || cfg.businessAccountId || null,
      phoneNumberId: conn.phoneNumberId || cfg.phoneNumberId || null,
      coexistenceEligible: coexistence.eligible,
      coexistenceMode:
        conn.coexistenceMode && conn.coexistenceMode !== 'not_checked'
          ? conn.coexistenceMode
          : coexistence.mode,
      coexistenceReasonAr: conn.coexistenceReasonAr || coexistence.summaryAr,
      webhookVerified: conn.webhookVerified,
      tokenStatus: cfg.accessToken ? 'env_configured' : conn.tokenStatus,
      lastConnectedAt: conn.lastConnectedAt,
      lastSuccessAt: conn.lastSuccessAt,
      lastError: conn.lastError,
      updatedAt: conn.updatedAt,
    },
    envReadiness: {
      isConfigured: cfg.isConfigured,
      hasEmbeddedSignupConfig: cfg.hasEmbeddedSignupConfig,
      metaAppIdPresent: Boolean(cfg.metaAppId),
      metaConfigIdPresent: Boolean(cfg.metaConfigId),
      graphApiVersion: cfg.graphApiVersion,
      missingFields: cfg.missingFields,
      missingEmbeddedSignupFields: cfg.missingEmbeddedSignupFields,
    },
    coexistence,
  };
}

export async function evaluateAndSaveCoexistenceCheck(params: {
  linkedDevicesCount?: number;
  hasOfficialMetaApproval?: boolean;
  existingBusinessPortfolioVerified?: boolean;
  actorProfileId?: string;
}) {
  const cfg = getWhatsAppConfig();
  const conn = await getOrCreateWhatsAppConnection();

  const coexistence = evaluateWhatsAppCoexistenceEligibility({
    metaAppIdSet: Boolean(cfg.metaAppId),
    metaAppSecretSet: Boolean(cfg.metaAppSecret),
    metaConfigIdSet: Boolean(cfg.metaConfigId),
    accessTokenSet: Boolean(cfg.accessToken),
    phoneNumberIdSet: Boolean(cfg.phoneNumberId || conn.phoneNumberId),
    businessPhoneIntl: conn.businessPhoneIntl || cfg.businessPhoneIntl,
    linkedDevicesCount: params.linkedDevicesCount,
    hasOfficialMetaApproval: params.hasOfficialMetaApproval,
    existingBusinessPortfolioVerified: params.existingBusinessPortfolioVerified,
  });

  const [updated] = await db
    .update(whatsappConnections)
    .set({
      coexistenceEligible: coexistence.eligible,
      coexistenceMode: coexistence.mode,
      coexistenceReasonAr: coexistence.summaryAr,
      connectedByProfileId: params.actorProfileId ?? conn.connectedByProfileId,
      updatedAt: new Date(),
    })
    .where(eq(whatsappConnections.connectionKey, 'default'))
    .returning();

  return { connection: updated, coexistence };
}

export async function connectViaEmbeddedSignup(params: {
  code: string;
  wabaId?: string;
  phoneNumberId?: string;
  businessAccountName?: string;
  coexistenceRequested?: boolean;
  actorProfileId: string;
}) {
  const cfg = getWhatsAppConfig();
  const conn = await getOrCreateWhatsAppConnection();

  if (!cfg.metaAppId || !cfg.metaAppSecret) {
    return {
      ok: false as const,
      statusCode: 400,
      error:
        'لا يمكن إكمال ربط Meta Embedded Signup قبل ضبط متغيرات META_APP_ID وMETA_APP_SECRET وMETA_CONFIG_ID في بيئة الخادم.',
      missingFields: cfg.missingEmbeddedSignupFields,
    };
  }

  try {
    const tokenUrl = new URL(`https://graph.facebook.com/${cfg.graphApiVersion}/oauth/access_token`);
    tokenUrl.searchParams.set('client_id', cfg.metaAppId);
    tokenUrl.searchParams.set('client_secret', cfg.metaAppSecret);
    tokenUrl.searchParams.set('code', params.code);

    const tokenRes = await fetch(tokenUrl.toString(), { method: 'GET' });
    const tokenJson = (await tokenRes.json()) as {
      access_token?: string;
      error?: { message?: string };
    };

    if (!tokenRes.ok || !tokenJson.access_token) {
      const errMsg = tokenJson.error?.message || 'فشل تبادل رمز Meta Embedded Signup على الخادم';
      await db
        .update(whatsappConnections)
        .set({ lastError: errMsg, status: 'error', updatedAt: new Date() })
        .where(eq(whatsappConnections.connectionKey, 'default'));
      return {
        ok: false as const,
        statusCode: 502,
        error: errMsg,
      };
    }

    const nextStatus = params.coexistenceRequested ? 'coexistence_active' : 'connected';
    const [updated] = await db
      .update(whatsappConnections)
      .set({
        status: nextStatus,
        wabaId: params.wabaId?.trim() || conn.wabaId || cfg.businessAccountId || null,
        phoneNumberId:
          params.phoneNumberId?.trim() || conn.phoneNumberId || cfg.phoneNumberId || null,
        businessAccountName: params.businessAccountName?.trim() || conn.businessAccountName,
        tokenStatus: 'embedded_exchanged',
        lastConnectedAt: new Date(),
        lastSuccessAt: new Date(),
        lastError: null,
        connectedByProfileId: params.actorProfileId,
        updatedAt: new Date(),
      })
      .where(eq(whatsappConnections.connectionKey, 'default'))
      .returning();

    return {
      ok: true as const,
      connection: updated,
      noteAr:
        'تم التحقق من الجلسة الرسمية على الخادم. احرص على إضافة WHATSAPP_ACCESS_TOKEN وWHATSAPP_PHONE_NUMBER_ID في متغيرات الخادم إذا تطلب النشر الدائم ذلك.',
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Network error';
    await db
      .update(whatsappConnections)
      .set({ lastError: msg, status: 'error', updatedAt: new Date() })
      .where(eq(whatsappConnections.connectionKey, 'default'));
    return { ok: false as const, statusCode: 502, error: msg };
  }
}

export async function testWhatsAppConnection() {
  const cfg = getWhatsAppConfig();
  const conn = await getOrCreateWhatsAppConnection();

  if (!cfg.isConfigured) {
    const reason = `المتغيرات البيئية لـ Meta Cloud API غير مكتملة: ${cfg.missingFields.join(', ')}`;
    await db
      .update(whatsappConnections)
      .set({ lastError: reason, tokenStatus: 'missing', updatedAt: new Date() })
      .where(eq(whatsappConnections.connectionKey, 'default'));

    return {
      ok: false,
      configured: false,
      statusLabel: 'WhatsApp API: Not Configured',
      error: reason,
      missingFields: cfg.missingFields,
    };
  }

  try {
    const url = `https://graph.facebook.com/${cfg.graphApiVersion}/${cfg.phoneNumberId}?fields=display_phone_number,verified_name,quality_rating`;
    const response = await fetch(url, {
      headers: { Authorization: `Bearer ${cfg.accessToken}` },
    });
    const data = (await response.json()) as {
      display_phone_number?: string;
      verified_name?: string;
      quality_rating?: string;
      error?: { message?: string };
    };

    if (!response.ok) {
      const errMsg = data.error?.message || `HTTP ${response.status}`;
      await db
        .update(whatsappConnections)
        .set({ lastError: errMsg, status: 'error', updatedAt: new Date() })
        .where(eq(whatsappConnections.connectionKey, 'default'));
      return {
        ok: false,
        configured: true,
        statusLabel: 'Meta Graph Error',
        error: errMsg,
      };
    }

    await db
      .update(whatsappConnections)
      .set({
        status: conn.coexistenceEligible ? 'coexistence_active' : 'connected',
        businessAccountName: data.verified_name || conn.businessAccountName,
        tokenStatus: 'env_configured',
        lastSuccessAt: new Date(),
        lastError: null,
        updatedAt: new Date(),
      })
      .where(eq(whatsappConnections.connectionKey, 'default'));

    return {
      ok: true,
      configured: true,
      statusLabel: 'Connected',
      verifiedName: data.verified_name || null,
      displayPhoneNumber: data.display_phone_number || null,
      qualityRating: data.quality_rating || null,
    };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : 'Network failure';
    await db
      .update(whatsappConnections)
      .set({ lastError: errMsg, status: 'error', updatedAt: new Date() })
      .where(eq(whatsappConnections.connectionKey, 'default'));
    return {
      ok: false,
      configured: true,
      statusLabel: 'Connection Failed',
      error: errMsg,
    };
  }
}

export async function disconnectWhatsAppConnection(actorProfileId: string) {
  await getOrCreateWhatsAppConnection();
  const [updated] = await db
    .update(whatsappConnections)
    .set({
      status: 'disconnected',
      wabaId: null,
      phoneNumberId: null,
      coexistenceEligible: false,
      coexistenceMode: 'not_checked',
      coexistenceReasonAr: 'تم قطع ربط القناة رسمياً بواسطة المدير العام.',
      tokenStatus: 'missing',
      lastError: null,
      connectedByProfileId: actorProfileId,
      updatedAt: new Date(),
    })
    .where(eq(whatsappConnections.connectionKey, 'default'))
    .returning();

  return updated;
}

export async function listWhatsAppTemplates() {
  const rows = await db
    .select()
    .from(whatsappMessageTemplates)
    .orderBy(asc(whatsappMessageTemplates.titleAr));

  if (rows.length > 0) {
    return rows.map((r) => ({
      id: r.id,
      key: r.key,
      metaTemplateName: r.metaTemplateName,
      category: r.category,
      language: r.language,
      titleAr: r.titleAr,
      bodyAr: r.bodyAr,
      bodyPreviewAr: r.bodyAr,
      variables: r.variablesJson ?? [],
      metaStatus: r.metaStatus,
      isDefault: r.isDefault,
      isActive: r.isActive,
      updatedAt: r.updatedAt,
    }));
  }

  return WHATSAPP_TEMPLATES.map((t) => ({
    id: t.key,
    key: t.key,
    metaTemplateName: t.metaTemplateName,
    category: t.key === 'service_rating' ? 'MARKETING' : 'UTILITY',
    language: 'ar',
    titleAr: t.titleAr,
    bodyAr: t.bodyPreviewAr,
    bodyPreviewAr: t.bodyPreviewAr,
    variables: t.variables,
    metaStatus: 'LOCAL_DRAFT',
    isDefault: true,
    isActive: true,
    updatedAt: null,
  }));
}

export async function upsertWhatsAppTemplate(params: {
  key: string;
  metaTemplateName: string;
  category: 'UTILITY' | 'MARKETING' | 'AUTHENTICATION';
  language: string;
  titleAr: string;
  bodyAr: string;
  variables: string[];
  metaStatus: 'LOCAL_DRAFT' | 'PENDING' | 'APPROVED' | 'REJECTED';
  isActive: boolean;
  actorProfileId: string;
}) {
  const [saved] = await db
    .insert(whatsappMessageTemplates)
    .values({
      key: params.key,
      metaTemplateName: params.metaTemplateName,
      category: params.category,
      language: params.language,
      titleAr: params.titleAr,
      bodyAr: params.bodyAr,
      variablesJson: params.variables,
      metaStatus: params.metaStatus,
      isDefault: false,
      isActive: params.isActive,
      updatedByProfileId: params.actorProfileId,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: whatsappMessageTemplates.key,
      set: {
        metaTemplateName: params.metaTemplateName,
        category: params.category,
        language: params.language,
        titleAr: params.titleAr,
        bodyAr: params.bodyAr,
        variablesJson: params.variables,
        metaStatus: params.metaStatus,
        isActive: params.isActive,
        updatedByProfileId: params.actorProfileId,
        updatedAt: new Date(),
      },
    })
    .returning();

  return saved;
}

export async function ensureConversationForPhone(params: {
  phoneNumber: string;
  customerId?: string | null;
  orderId?: string | null;
  customerName?: string | null;
  preview?: string | null;
  direction?: 'inbound' | 'outbound' | 'system';
  isInboundCustomerMsg?: boolean;
}) {
  const normalizedPhone = normalizePhoneDigits(params.phoneNumber);
  if (!normalizedPhone) return null;

  let resolvedCustomerId = params.customerId ?? null;
  let resolvedCustomerName = params.customerName?.trim() || null;

  if (!resolvedCustomerId) {
    const tail = normalizedPhone.slice(-9);
    const matchedCustomers = await db
      .select({ id: customers.id, fullName: customers.fullName, primaryPhone: customers.primaryPhone })
      .from(customers)
      .where(ilike(customers.primaryPhone, `%${tail}%`))
      .limit(5);
    const exact = matchedCustomers.find(
      (c) => normalizePhoneDigits(c.primaryPhone) === normalizedPhone,
    );
    if (exact) {
      resolvedCustomerId = exact.id;
      resolvedCustomerName = resolvedCustomerName || exact.fullName;
    }
  } else if (!resolvedCustomerName) {
    const [cust] = await db
      .select({ fullName: customers.fullName })
      .from(customers)
      .where(eq(customers.id, resolvedCustomerId))
      .limit(1);
    if (cust) resolvedCustomerName = cust.fullName;
  }

  const now = new Date();
  const [existing] = await db
    .select()
    .from(whatsappConversations)
    .where(eq(whatsappConversations.phoneNumber, normalizedPhone))
    .limit(1);

  if (existing) {
    const [updated] = await db
      .update(whatsappConversations)
      .set({
        customerId: resolvedCustomerId ?? existing.customerId,
        orderId: params.orderId ?? existing.orderId,
        customerName: resolvedCustomerName ?? existing.customerName,
        status:
          params.isInboundCustomerMsg && existing.status === 'closed'
            ? 'open'
            : existing.status,
        unreadCount: params.isInboundCustomerMsg
          ? existing.unreadCount + 1
          : existing.unreadCount,
        lastCustomerMessageAt: params.isInboundCustomerMsg
          ? now
          : existing.lastCustomerMessageAt,
        lastMessagePreview: params.preview ?? existing.lastMessagePreview,
        lastMessageDirection: params.direction ?? existing.lastMessageDirection,
        lastMessageAt: params.preview ? now : existing.lastMessageAt,
        updatedAt: now,
      })
      .where(eq(whatsappConversations.id, existing.id))
      .returning();
    return updated;
  }

  const [created] = await db
    .insert(whatsappConversations)
    .values({
      phoneNumber: normalizedPhone,
      customerId: resolvedCustomerId,
      orderId: params.orderId ?? null,
      customerName: resolvedCustomerName,
      status: params.isInboundCustomerMsg ? 'new' : 'open',
      unreadCount: params.isInboundCustomerMsg ? 1 : 0,
      lastCustomerMessageAt: params.isInboundCustomerMsg ? now : null,
      lastMessagePreview: params.preview ?? null,
      lastMessageDirection: params.direction ?? null,
      lastMessageAt: params.preview ? now : null,
    })
    .onConflictDoNothing({ target: whatsappConversations.phoneNumber })
    .returning();

  if (created) return created;

  const [retry] = await db
    .select()
    .from(whatsappConversations)
    .where(eq(whatsappConversations.phoneNumber, normalizedPhone))
    .limit(1);
  return retry;
}

export async function dispatchMetaCloudApiRequest(params: {
  phoneNumber: string;
  messageType: 'template' | 'text' | 'document';
  templateName: string | null;
  previewText: string;
  language?: string;
}): Promise<
  | { ok: true; providerMessageId: string }
  | { ok: false; notConfigured?: boolean; errorCode: string; errorMessage: string }
> {
  const cfg = getWhatsAppConfig();
  if (!cfg.isConfigured) {
    return {
      ok: false,
      notConfigured: true,
      errorCode: 'NOT_CONFIGURED',
      errorMessage: `WhatsApp API: Not Configured. المتغيرات الناقصة: ${cfg.missingFields.join(', ')}`,
    };
  }

  const endpoint = `https://graph.facebook.com/${cfg.graphApiVersion}/${cfg.phoneNumberId}/messages`;
  const payload =
    params.messageType === 'template' && params.templateName
      ? {
          messaging_product: 'whatsapp',
          to: params.phoneNumber,
          type: 'template',
          template: {
            name: params.templateName,
            language: { code: params.language || 'ar' },
          },
        }
      : {
          messaging_product: 'whatsapp',
          to: params.phoneNumber,
          type: 'text',
          text: { body: params.previewText },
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
      return {
        ok: false,
        errorCode: String(data.error?.code ?? response.status),
        errorMessage: data.error?.message || 'فشل الإرسال عبر Meta Cloud API',
      };
    }

    return { ok: true, providerMessageId: data.messages[0].id };
  } catch (err) {
    return {
      ok: false,
      errorCode: 'NETWORK_ERROR',
      errorMessage: err instanceof Error ? err.message : 'Network error',
    };
  }
}

export async function sendWhatsAppMessage(input: SendWhatsAppInput) {
  const cfg = getWhatsAppConfig();
  const normalizedPhone = normalizePhoneDigits(input.phoneNumber);
  const recipientRole = input.recipientRole ?? 'customer';

  if (input.idempotencyKey) {
    const [existing] = await db
      .select()
      .from(whatsappMessages)
      .where(eq(whatsappMessages.idempotencyKey, input.idempotencyKey))
      .limit(1);
    if (existing) {
      return {
        configured: cfg.isConfigured,
        dispatched: existing.status === 'sent' || existing.status === 'SENT' || existing.status === 'delivered' || existing.status === 'read',
        deduplicated: true,
        status: existing.status,
        message: existing,
        missingFields: cfg.missingFields,
      };
    }
  }

  let previewText = input.customText?.trim() || '';
  let templateName: string | null = input.metaTemplateNameOverride ?? null;

  if (input.messageType === 'template' && input.templateKey) {
    const [dbTpl] = await db
      .select()
      .from(whatsappMessageTemplates)
      .where(eq(whatsappMessageTemplates.key, input.templateKey))
      .limit(1);

    if (dbTpl) {
      let body = dbTpl.bodyAr;
      for (const [k, v] of Object.entries(input.variables ?? {})) {
        body = body.replaceAll(`{{${k}}}`, v || '—');
      }
      body = body.replace(/\{\{[^}]+\}\}/g, '—');
      previewText = input.customText?.trim() || body;
      templateName = templateName || dbTpl.metaTemplateName;
    } else {
      const rendered = renderWhatsAppTemplatePreview(input.templateKey, input.variables);
      previewText = input.customText?.trim() || rendered.renderedText;
      templateName = templateName || rendered.template.metaTemplateName;
    }
  }

  const conversation =
    input.conversationId
      ? { id: input.conversationId }
      : recipientRole === 'customer'
        ? await ensureConversationForPhone({
            phoneNumber: normalizedPhone,
            customerId: input.customerId,
            orderId: input.orderId,
            preview: previewText,
            direction: 'outbound',
          })
        : null;

  if (!cfg.isConfigured) {
    const [logged] = await db
      .insert(whatsappMessages)
      .values({
        conversationId: conversation?.id ?? null,
        customerId: input.customerId ?? null,
        orderId: input.orderId ?? null,
        direction: 'outbound',
        recipientRole,
        senderType: input.senderType ?? 'system',
        staffName: input.staffName ?? null,
        eventType: input.eventType ?? null,
        idempotencyKey: input.idempotencyKey ?? null,
        phoneNumber: normalizedPhone,
        messageType: input.messageType,
        templateName,
        payloadPreview: previewText,
        mediaUrl: input.mediaUrl ?? null,
        mediaMime: input.mediaMime ?? null,
        windowType:
          input.windowType ??
          (input.messageType === 'template' ? 'template' : 'service_window'),
        status: recipientRole === 'business' ? 'PENDING' : 'not_configured',
        attempts: 0,
        errorCode: 'NOT_CONFIGURED',
        errorMessage: `WhatsApp API: Not Configured. المتغيرات الناقصة: ${cfg.missingFields.join(', ')}`,
        createdByProfileId: input.createdByProfileId ?? null,
      })
      .returning();

    return {
      configured: false,
      dispatched: false,
      deduplicated: false,
      channelMode: 'unconfigured' as const,
      status: logged.status,
      message: logged,
      missingFields: cfg.missingFields,
    };
  }

  const [queuedMsg] = await db
    .insert(whatsappMessages)
    .values({
      conversationId: conversation?.id ?? null,
      customerId: input.customerId ?? null,
      orderId: input.orderId ?? null,
      direction: 'outbound',
      recipientRole,
      senderType: input.senderType ?? 'system',
      staffName: input.staffName ?? null,
      eventType: input.eventType ?? null,
      idempotencyKey: input.idempotencyKey ?? null,
      phoneNumber: normalizedPhone,
      messageType: input.messageType,
      templateName,
      payloadPreview: previewText,
      mediaUrl: input.mediaUrl ?? null,
      mediaMime: input.mediaMime ?? null,
      windowType:
        input.windowType ??
        (input.messageType === 'template' ? 'template' : 'service_window'),
      status: 'PENDING',
      attempts: 0,
      createdByProfileId: input.createdByProfileId ?? null,
    })
    .returning();

  const outboxIdempotency = input.idempotencyKey
    ? `outbox:${input.idempotencyKey}`
    : `outbox:${queuedMsg.id}`;

  const [outboxRow] = await db
    .insert(whatsappOutbox)
    .values({
      conversationId: conversation?.id ?? null,
      messageId: queuedMsg.id,
      customerId: input.customerId ?? null,
      orderId: input.orderId ?? null,
      recipientPhone: normalizedPhone,
      eventType: input.eventType ?? input.messageType,
      payloadJson: {
        messageType: input.messageType,
        templateName,
        previewText,
      },
      status: 'queued',
      attempts: 0,
      maxAttempts: 5,
      idempotencyKey: outboxIdempotency,
    })
    .returning();

  const sendResult = await dispatchMetaCloudApiRequest({
    phoneNumber: normalizedPhone,
    messageType: input.messageType,
    templateName,
    previewText,
  });

  if (sendResult.ok) {
    const now = new Date();
    const [sentRow] = await db
      .update(whatsappMessages)
      .set({
        providerMessageId: sendResult.providerMessageId,
        status: 'sent',
        attempts: 1,
        sentAt: now,
        errorCode: null,
        errorMessage: null,
      })
      .where(eq(whatsappMessages.id, queuedMsg.id))
      .returning();

    await db
      .update(whatsappOutbox)
      .set({
        status: 'sent',
        attempts: 1,
        lastError: null,
        updatedAt: now,
      })
      .where(eq(whatsappOutbox.id, outboxRow.id));

    await db
      .update(whatsappConnections)
      .set({ lastSuccessAt: now, lastError: null, updatedAt: now })
      .where(eq(whatsappConnections.connectionKey, 'default'));

    return {
      configured: true,
      dispatched: true,
      deduplicated: false,
      status: 'sent',
      message: sentRow,
      missingFields: [],
    };
  }

  const nextRetry = new Date(Date.now() + 2 * 60 * 1000);
  const [failedRow] = await db
    .update(whatsappMessages)
    .set({
      status: 'RETRYING',
      attempts: 1,
      nextRetryAt: nextRetry,
      errorCode: sendResult.errorCode,
      errorMessage: sendResult.errorMessage,
    })
    .where(eq(whatsappMessages.id, queuedMsg.id))
    .returning();

  await db
    .update(whatsappOutbox)
    .set({
      status: 'retry_scheduled',
      attempts: 1,
      nextRetryAt: nextRetry,
      lastError: sendResult.errorMessage,
      updatedAt: new Date(),
    })
    .where(eq(whatsappOutbox.id, outboxRow.id));

  return {
    configured: true,
    dispatched: false,
    deduplicated: false,
    status: 'RETRYING',
    message: failedRow,
    missingFields: [],
  };
}

export async function processDueWhatsAppOutbox(): Promise<{
  processed: number;
  sent: number;
  rescheduled: number;
}> {
  const cfg = getWhatsAppConfig();
  if (!cfg.isConfigured) {
    return { processed: 0, sent: 0, rescheduled: 0 };
  }

  const now = new Date();
  const dueRows = await db
    .select()
    .from(whatsappOutbox)
    .where(
      and(
        or(eq(whatsappOutbox.status, 'queued'), eq(whatsappOutbox.status, 'retry_scheduled')),
        or(sql`${whatsappOutbox.nextRetryAt} IS NULL`, lte(whatsappOutbox.nextRetryAt, now)),
      ),
    )
    .orderBy(asc(whatsappOutbox.createdAt))
    .limit(20);

  let sent = 0;
  let rescheduled = 0;

  for (const job of dueRows) {
    const payload = job.payloadJson as {
      messageType?: 'template' | 'text' | 'document';
      templateName?: string | null;
      previewText?: string;
    };
    const nextAttempt = job.attempts + 1;
    const res = await dispatchMetaCloudApiRequest({
      phoneNumber: job.recipientPhone,
      messageType: payload.messageType ?? 'text',
      templateName: payload.templateName ?? null,
      previewText: payload.previewText ?? '',
    });

    if (res.ok) {
      sent += 1;
      await db
        .update(whatsappOutbox)
        .set({ status: 'sent', attempts: nextAttempt, lastError: null, updatedAt: new Date() })
        .where(eq(whatsappOutbox.id, job.id));
      if (job.messageId) {
        await db
          .update(whatsappMessages)
          .set({
            providerMessageId: res.providerMessageId,
            status: 'sent',
            attempts: nextAttempt,
            sentAt: new Date(),
            errorCode: null,
            errorMessage: null,
          })
          .where(eq(whatsappMessages.id, job.messageId));
      }
    } else {
      const dead = nextAttempt >= job.maxAttempts;
      const delayMin = Math.min(60, 2 * nextAttempt * nextAttempt);
      const nextRetry = dead ? null : new Date(Date.now() + delayMin * 60 * 1000);
      rescheduled += 1;
      await db
        .update(whatsappOutbox)
        .set({
          status: dead ? 'dead_letter' : 'retry_scheduled',
          attempts: nextAttempt,
          nextRetryAt: nextRetry,
          lastError: res.errorMessage,
          updatedAt: new Date(),
        })
        .where(eq(whatsappOutbox.id, job.id));
      if (job.messageId) {
        await db
          .update(whatsappMessages)
          .set({
            status: dead ? 'FAILED' : 'RETRYING',
            attempts: nextAttempt,
            nextRetryAt: nextRetry,
            errorCode: res.errorCode,
            errorMessage: res.errorMessage,
          })
          .where(eq(whatsappMessages.id, job.messageId));
      }
    }
  }

  return { processed: dueRows.length, sent, rescheduled };
}

export async function listWhatsAppOutbox(limitCount = 50) {
  return db
    .select()
    .from(whatsappOutbox)
    .orderBy(desc(whatsappOutbox.createdAt))
    .limit(limitCount);
}

export async function retryWhatsAppOutboxItem(outboxId: string) {
  const [updated] = await db
    .update(whatsappOutbox)
    .set({
      status: 'queued',
      nextRetryAt: null,
      updatedAt: new Date(),
    })
    .where(eq(whatsappOutbox.id, outboxId))
    .returning();

  if (!updated) return null;
  await processDueWhatsAppOutbox();
  const [refreshed] = await db
    .select()
    .from(whatsappOutbox)
    .where(eq(whatsappOutbox.id, outboxId))
    .limit(1);
  return refreshed ?? updated;
}

export async function listWhatsAppConversations(params?: {
  status?: 'new' | 'open' | 'closed' | 'all';
  q?: string;
  limit?: number;
}) {
  const conditions: SQL[] = [];
  if (params?.status && params.status !== 'all') {
    conditions.push(eq(whatsappConversations.status, params.status));
  }
  if (params?.q && params.q.trim()) {
    const term = `%${params.q.trim()}%`;
    conditions.push(
      or(
        ilike(whatsappConversations.phoneNumber, term),
        ilike(whatsappConversations.customerName, term),
        ilike(whatsappConversations.lastMessagePreview, term),
      )!,
    );
  }

  const base = db
    .select({
      conv: whatsappConversations,
      customerFullName: customers.fullName,
      customerCode: customers.customerCode,
      customerLoyalty: customers.loyaltyPoints,
      latestOrderNumber: orders.orderNumber,
      latestOrderStatus: orders.status,
      latestOrderTotal: orders.totalIqd,
    })
    .from(whatsappConversations)
    .leftJoin(customers, eq(whatsappConversations.customerId, customers.id))
    .leftJoin(orders, eq(whatsappConversations.orderId, orders.id));

  const filtered =
    conditions.length === 1
      ? base.where(conditions[0])
      : conditions.length > 1
        ? base.where(and(...conditions))
        : base;

  const rows = await filtered
    .orderBy(desc(whatsappConversations.lastMessageAt), desc(whatsappConversations.updatedAt))
    .limit(params?.limit ?? 80);

  return rows.map((r) => {
    const serviceWindow = isWithinWhatsAppServiceWindow(r.conv.lastCustomerMessageAt);
    return {
      ...r.conv,
      customerFullName: r.customerFullName || r.conv.customerName || 'عميل غيمة',
      customerCode: r.customerCode,
      customerLoyalty: r.customerLoyalty ?? 0,
      latestOrderNumber: r.latestOrderNumber,
      latestOrderStatus: r.latestOrderStatus,
      latestOrderTotal: r.latestOrderTotal,
      withinServiceWindow: serviceWindow.withinWindow,
      serviceWindowExpiresAt: serviceWindow.expiresAt,
      serviceWindowRemainingMinutes: serviceWindow.remainingMinutes,
    };
  });
}

export async function getConversationDetail(conversationId: string, markRead = true) {
  const [conv] = await db
    .select()
    .from(whatsappConversations)
    .where(eq(whatsappConversations.id, conversationId))
    .limit(1);
  if (!conv) return null;

  if (markRead && conv.unreadCount > 0) {
    await db
      .update(whatsappConversations)
      .set({ unreadCount: 0, updatedAt: new Date() })
      .where(eq(whatsappConversations.id, conversationId));
  }

  const messages = await db
    .select()
    .from(whatsappMessages)
    .where(
      or(
        eq(whatsappMessages.conversationId, conversationId),
        eq(whatsappMessages.phoneNumber, conv.phoneNumber),
      ),
    )
    .orderBy(asc(whatsappMessages.createdAt))
    .limit(120);

  const [customerRow] = conv.customerId
    ? await db.select().from(customers).where(eq(customers.id, conv.customerId)).limit(1)
    : [];

  const recentOrders = conv.customerId
    ? await db
        .select({
          id: orders.id,
          orderNumber: orders.orderNumber,
          status: orders.status,
          totalIqd: orders.totalIqd,
          remainingIqd: orders.remainingIqd,
          createdAt: orders.createdAt,
        })
        .from(orders)
        .where(eq(orders.customerId, conv.customerId))
        .orderBy(desc(orders.createdAt))
        .limit(5)
    : [];

  const [consent] = await db
    .select()
    .from(whatsappCustomerConsents)
    .where(eq(whatsappCustomerConsents.phoneNumber, conv.phoneNumber))
    .limit(1);

  const serviceWindow = isWithinWhatsAppServiceWindow(conv.lastCustomerMessageAt);

  return {
    conversation: {
      ...conv,
      unreadCount: markRead ? 0 : conv.unreadCount,
      withinServiceWindow: serviceWindow.withinWindow,
      serviceWindowExpiresAt: serviceWindow.expiresAt,
      serviceWindowRemainingMinutes: serviceWindow.remainingMinutes,
    },
    customer: customerRow ?? null,
    recentOrders,
    consent: consent ?? null,
    messages,
  };
}

export async function sendConversationReply(params: {
  conversationId: string;
  messageType: 'text' | 'template' | 'internal_note';
  templateKey?: SendWhatsAppInput['templateKey'];
  variables?: Record<string, string>;
  customText?: string;
  orderId?: string;
  actorProfileId: string;
  staffName: string;
}) {
  const [conv] = await db
    .select()
    .from(whatsappConversations)
    .where(eq(whatsappConversations.id, params.conversationId))
    .limit(1);

  if (!conv) {
    return { ok: false as const, statusCode: 404, error: 'المحادثة غير موجودة' };
  }

  if (params.messageType === 'internal_note') {
    const body = params.customText?.trim();
    if (!body) {
      return { ok: false as const, statusCode: 400, error: 'اكتب الملاحظة الداخلية أولاً' };
    }
    const [noteRow] = await db
      .insert(whatsappMessages)
      .values({
        conversationId: conv.id,
        customerId: conv.customerId,
        orderId: params.orderId ?? conv.orderId,
        direction: 'outbound',
        recipientRole: 'customer',
        senderType: 'staff',
        staffName: params.staffName,
        eventType: 'internal_note',
        phoneNumber: conv.phoneNumber,
        messageType: 'text',
        payloadPreview: body,
        windowType: 'internal_note',
        isInternalNote: true,
        status: 'READ',
        createdByProfileId: params.actorProfileId,
      })
      .returning();

    return { ok: true as const, message: noteRow, dispatched: true, configured: true };
  }

  const serviceWindow = isWithinWhatsAppServiceWindow(conv.lastCustomerMessageAt);
  if (params.messageType === 'text' && !serviceWindow.withinWindow) {
    return {
      ok: false as const,
      statusCode: 409,
      code: 'OUTSIDE_24H_WINDOW',
      error:
        'مرت أكثر من 24 ساعة على آخر رسالة من العميل (نافذة خدمة العملاء مغلقة). حسب سياسة Meta الرسمية، يلزم استخدام قالب معتمد (Approved Template) لإعادة بدء المحادثة.',
    };
  }

  const sendRes = await sendWhatsAppMessage({
    conversationId: conv.id,
    customerId: conv.customerId ?? undefined,
    orderId: params.orderId ?? conv.orderId ?? undefined,
    phoneNumber: conv.phoneNumber,
    recipientRole: 'customer',
    senderType: 'staff',
    staffName: params.staffName,
    messageType: params.messageType,
    templateKey: params.templateKey,
    variables: params.variables,
    customText: params.customText,
    windowType: params.messageType === 'template' ? 'template' : 'service_window',
    createdByProfileId: params.actorProfileId,
    eventType: 'inbox_staff_reply',
  });

  await db
    .update(whatsappConversations)
    .set({
      status: 'open',
      unreadCount: 0,
      lastMessagePreview: sendRes.message.payloadPreview,
      lastMessageDirection: 'outbound',
      lastMessageAt: new Date(),
      assignedProfileId: conv.assignedProfileId ?? params.actorProfileId,
      updatedAt: new Date(),
    })
    .where(eq(whatsappConversations.id, conv.id));

  return {
    ok: true as const,
    message: sendRes.message,
    dispatched: sendRes.dispatched,
    configured: sendRes.configured,
    status: sendRes.status,
  };
}

export async function logClickToChatAttempt(params: {
  phoneNumber: string;
  messagePreview: string;
  customerId?: string;
  orderId?: string;
  conversationId?: string;
  requestedStatus?: string;
  actorProfileId: string;
  staffName: string;
}) {
  const normalizedPhone = normalizePhoneDigits(params.phoneNumber);
  const status = sanitizeClickToChatAttemptLabel(params.requestedStatus);

  const conversation =
    params.conversationId
      ? { id: params.conversationId }
      : await ensureConversationForPhone({
          phoneNumber: normalizedPhone,
          customerId: params.customerId,
          orderId: params.orderId,
          preview: params.messagePreview,
          direction: 'outbound',
        });

  const [logged] = await db
    .insert(whatsappMessages)
    .values({
      conversationId: conversation?.id ?? null,
      customerId: params.customerId ?? null,
      orderId: params.orderId ?? null,
      direction: 'outbound',
      recipientRole: 'customer',
      senderType: 'staff',
      staffName: params.staffName,
      eventType: 'click_to_chat_manual',
      phoneNumber: normalizedPhone,
      messageType: 'text',
      payloadPreview: params.messagePreview,
      windowType: 'click_to_chat',
      status, // STRICTLY 'click_to_chat' or 'pending_manual', NEVER 'SENT'
      attempts: 0,
      createdByProfileId: params.actorProfileId,
    })
    .returning();

  if (conversation?.id) {
    await db
      .update(whatsappConversations)
      .set({
        lastMessagePreview: params.messagePreview,
        lastMessageDirection: 'outbound',
        lastMessageAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(whatsappConversations.id, conversation.id));
  }

  return {
    logged,
    waMeUrl: buildWaMeUrl(normalizedPhone, params.messagePreview),
    warningAr:
      'تم فتح رابط المحادثة المباشر (wa.me). هذا الإجراء لا يؤكد الإرسال تلقائياً ويجب على الموظف إتمام الإرسال يدوياً داخل تطبيق واتساب.',
  };
}

export async function upsertWhatsAppConsent(params: {
  customerId?: string;
  phoneNumber: string;
  utilityOptIn?: boolean;
  marketingOptIn?: boolean;
  source?: string;
  actorProfileId?: string;
}) {
  const normalizedPhone = normalizePhoneDigits(params.phoneNumber);
  const now = new Date();

  const [saved] = await db
    .insert(whatsappCustomerConsents)
    .values({
      customerId: params.customerId ?? null,
      phoneNumber: normalizedPhone,
      utilityOptIn: params.utilityOptIn ?? true,
      marketingOptIn: params.marketingOptIn ?? false,
      source: params.source ?? 'admin',
      updatedByProfileId: params.actorProfileId ?? null,
      consentedAt: params.marketingOptIn ? now : null,
      revokedAt: params.marketingOptIn === false ? now : null,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: whatsappCustomerConsents.phoneNumber,
      set: {
        customerId: params.customerId ?? undefined,
        utilityOptIn: params.utilityOptIn ?? undefined,
        marketingOptIn: params.marketingOptIn ?? undefined,
        source: params.source ?? 'admin',
        updatedByProfileId: params.actorProfileId ?? undefined,
        consentedAt: params.marketingOptIn ? now : undefined,
        revokedAt: params.marketingOptIn === false ? now : undefined,
        updatedAt: now,
      },
    })
    .returning();

  return saved;
}

export async function sendBusinessBookingWhatsAppNotification(params: {
  orderId: string;
  customerId?: string | null;
  createdByProfileId?: string | null;
  forceResend?: boolean;
  booking: Parameters<typeof buildAdminBookingWhatsAppMessage>[0];
}) {
  const cfg = getWhatsAppConfig();
  const messagePreview = buildAdminBookingWhatsAppMessage(params.booking);
  const waMeUrl = buildWaMeUrl(cfg.businessPhoneLocal, messagePreview);

  const sendRes = await sendWhatsAppMessage({
    orderId: params.orderId,
    customerId: params.customerId ?? undefined,
    createdByProfileId: params.createdByProfileId ?? undefined,
    phoneNumber: cfg.businessPhoneLocal,
    recipientRole: 'business',
    messageType: 'text',
    eventType: 'booking_admin_alert',
    idempotencyKey: params.forceResend ? undefined : `booking_admin:${params.orderId}`,
    customText: messagePreview,
  });

  return {
    targetNumber: cfg.businessPhoneLocal,
    targetIntl: cfg.businessPhoneIntl,
    configured: sendRes.configured,
    dispatched: sendRes.dispatched,
    requiresUserSend: !sendRes.dispatched,
    status: sendRes.status,
    waMeUrl,
    messagePreview,
    logId: sendRes.message?.id ?? null,
  };
}

export async function processWhatsAppWebhook(
  rawBody: Buffer,
  signatureHeader: string | undefined,
  parsedPayload: Record<string, unknown>,
  overrideAppSecret?: string,
) {
  const cfg = getWhatsAppConfig();
  const effectiveSecret = overrideAppSecret ?? (cfg.webhookSecret || cfg.appSecret || cfg.metaAppSecret);
  if (!effectiveSecret) {
    return { accepted: false, reason: 'WHATSAPP_APP_SECRET_NOT_CONFIGURED' as const };
  }

  const valid = verifyMetaWebhookSignature(rawBody, signatureHeader, effectiveSecret);
  if (!valid) {
    return { accepted: false, reason: 'INVALID_SIGNATURE' as const };
  }

  await db
    .update(whatsappConnections)
    .set({ webhookVerified: true, lastSuccessAt: new Date(), updatedAt: new Date() })
    .where(eq(whatsappConnections.connectionKey, 'default'))
    .catch(() => {});

  const entries = (parsedPayload.entry as Array<Record<string, unknown>>) || [];
  let processedCount = 0;

  for (const entry of entries) {
    const changes = (entry.changes as Array<Record<string, unknown>>) || [];
    for (const change of changes) {
      const value = (change.value as Record<string, unknown>) || {};
      const statuses = (value.statuses as Array<Record<string, unknown>>) || [];
      const inboundMessages = (value.messages as Array<Record<string, unknown>>) || [];
      const contacts = (value.contacts as Array<Record<string, unknown>>) || [];
      const firstProfileName =
        (contacts[0]?.profile as Record<string, unknown> | undefined)?.name as string | undefined;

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

        const conv = await ensureConversationForPhone({
          phoneNumber: fromPhone || 'unknown',
          customerName: firstProfileName ?? null,
          preview: previewBody,
          direction: 'inbound',
          isInboundCustomerMsg: true,
        });

        await db.insert(whatsappMessages).values({
          conversationId: conv?.id ?? null,
          customerId: conv?.customerId ?? null,
          orderId: conv?.orderId ?? null,
          direction: 'inbound',
          senderType: 'customer',
          eventType: 'inbound_webhook',
          idempotencyKey: providerMsgId ? `inbound:${providerMsgId}` : null,
          phoneNumber: fromPhone || 'unknown',
          messageType: msgType === 'document' ? 'document' : 'text',
          payloadPreview: previewBody,
          providerMessageId: providerMsgId || null,
          windowType: 'service_window',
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
