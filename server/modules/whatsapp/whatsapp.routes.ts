import express, { Router } from 'express';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../../src/db/index.ts';
import { whatsappConversations } from '../../../src/db/schema.ts';
import { requireAuth, requirePermission, type AuthRequest } from '../../middleware/auth.ts';
import { writeAuditLog } from '../../utils/audit.ts';
import { canDisconnectWhatsApp, hasPermission } from '../../../src/utils/domainRules.ts';
import { getWhatsAppConfig } from './whatsapp.config.ts';
import { renderWhatsAppTemplatePreview } from './whatsapp.templates.ts';
import {
  connectViaEmbeddedSignup,
  disconnectWhatsAppConnection,
  ensureConversationForPhone,
  evaluateAndSaveCoexistenceCheck,
  getConversationDetail,
  getOrCreateWhatsAppSettings,
  getWhatsAppConnectionDetails,
  listRecentWhatsAppMessages,
  listWhatsAppConversations,
  listWhatsAppOutbox,
  listWhatsAppTemplates,
  logClickToChatAttempt,
  processWhatsAppWebhook,
  retryWhatsAppOutboxItem,
  sendConversationReply,
  sendWhatsAppMessage,
  testWhatsAppConnection,
  upsertWhatsAppConsent,
  upsertWhatsAppTemplate,
} from './whatsapp.service.ts';

export const whatsappRouter = Router();

// Meta Webhook Verification (GET)
whatsappRouter.get('/webhook', (req, res) => {
  const cfg = getWhatsAppConfig();
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];

  if (cfg.verifyToken && mode === 'subscribe' && token === cfg.verifyToken) {
    return res.status(200).send(String(challenge ?? ''));
  }
  return res.status(403).json({ error: 'Webhook verification failed' });
});

// Meta Webhook Receiver (POST with raw body signature check)
whatsappRouter.post(
  '/webhook',
  express.raw({ type: 'application/json' }),
  async (req, res) => {
    const rawBuffer = Buffer.isBuffer(req.body)
      ? req.body
      : Buffer.from(JSON.stringify(req.body ?? {}));

    let parsed: Record<string, unknown> = {};
    try {
      parsed = JSON.parse(rawBuffer.toString('utf8'));
    } catch {
      return res.status(400).json({ error: 'Invalid JSON payload' });
    }

    const sig = req.header('x-hub-signature-256');
    const result = await processWhatsAppWebhook(rawBuffer, sig, parsed);
    if (!result.accepted) {
      return res.status(401).json({ error: result.reason });
    }
    return res.status(200).json({ status: 'ok', processedCount: result.processedCount });
  },
);

// Non-webhook WhatsApp routes use standard JSON parsing
whatsappRouter.use(express.json({ limit: '4mb' }));

whatsappRouter.get(
  '/status',
  requireAuth,
  requirePermission('whatsapp.read'),
  async (_req, res) => {
    const cfg = getWhatsAppConfig();
    const settings = await getOrCreateWhatsAppSettings();
    const templates = await listWhatsAppTemplates();
    const connDetails = await getWhatsAppConnectionDetails();
    res.json({
      isConfigured: cfg.isConfigured,
      statusLabel: cfg.isConfigured ? 'Configured' : 'WhatsApp API: Not Configured',
      missingFields: cfg.missingFields,
      graphApiVersion: cfg.graphApiVersion,
      templates,
      settings,
      connection: connDetails.connection,
      coexistence: connDetails.coexistence,
      envReadiness: connDetails.envReadiness,
    });
  },
);

whatsappRouter.get(
  '/connection',
  requireAuth,
  requirePermission('whatsapp.read'),
  async (_req, res) => {
    const details = await getWhatsAppConnectionDetails();
    const settings = await getOrCreateWhatsAppSettings();
    res.json({ ...details, settings });
  },
);

const coexistenceCheckSchema = z.object({
  linkedDevicesCount: z.number().int().min(0).max(20).optional(),
  hasOfficialMetaApproval: z.boolean().optional(),
  existingBusinessPortfolioVerified: z.boolean().optional(),
});

whatsappRouter.post(
  '/coexistence-check',
  requireAuth,
  requirePermission('whatsapp.manage'),
  async (req: AuthRequest, res) => {
    const parsed = coexistenceCheckSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res.status(400).json({ error: 'مدخلات فحص التعايش غير صالحة' });
    }
    const result = await evaluateAndSaveCoexistenceCheck({
      ...parsed.data,
      actorProfileId: req.actor!.profileId,
    });
    await writeAuditLog({
      actorProfileId: req.actor!.profileId,
      actorEmail: req.actor!.email,
      actorRole: req.actor!.roles.join(','),
      action: 'WHATSAPP_COEXISTENCE_CHECK',
      targetTable: 'whatsapp_connections',
      targetId: result.connection.id,
      metadata: result.coexistence,
      ipAddress: req.ip,
    });
    return res.json(result);
  },
);

const embeddedSignupSchema = z.object({
  code: z.string().trim().min(6).max(2000),
  wabaId: z.string().trim().max(120).optional(),
  phoneNumberId: z.string().trim().max(120).optional(),
  businessAccountName: z.string().trim().max(160).optional(),
  coexistenceRequested: z.boolean().optional(),
});

whatsappRouter.post(
  '/connect/embedded-signup',
  requireAuth,
  requirePermission('whatsapp.manage'),
  async (req: AuthRequest, res) => {
    const parsed = embeddedSignupSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'رمز التفويض (Code) من Meta غير صالح أو ناقص' });
    }

    const result = await connectViaEmbeddedSignup({
      ...parsed.data,
      actorProfileId: req.actor!.profileId,
    });

    await writeAuditLog({
      actorProfileId: req.actor!.profileId,
      actorEmail: req.actor!.email,
      actorRole: req.actor!.roles.join(','),
      action: 'WHATSAPP_EMBEDDED_SIGNUP',
      targetTable: 'whatsapp_connections',
      targetId: result.ok ? result.connection.id : 'failed',
      metadata: {
        ok: result.ok,
        wabaId: parsed.data.wabaId ?? null,
        phoneNumberId: parsed.data.phoneNumberId ?? null,
      },
      ipAddress: req.ip,
    });

    if (!result.ok) {
      return res.status(result.statusCode).json({
        error: result.error,
        missingFields: result.missingFields ?? [],
      });
    }
    return res.json(result);
  },
);

whatsappRouter.post(
  '/test',
  requireAuth,
  requirePermission('whatsapp.manage'),
  async (req: AuthRequest, res) => {
    const result = await testWhatsAppConnection();
    await writeAuditLog({
      actorProfileId: req.actor!.profileId,
      actorEmail: req.actor!.email,
      actorRole: req.actor!.roles.join(','),
      action: 'WHATSAPP_TEST_CONNECTION',
      targetTable: 'whatsapp_connections',
      targetId: 'default',
      metadata: result,
      ipAddress: req.ip,
    });
    return res.json(result);
  },
);

whatsappRouter.post(
  '/disconnect',
  requireAuth,
  async (req: AuthRequest, res) => {
    const actor = req.actor!;
    if (!canDisconnectWhatsApp(actor.roles)) {
      return res.status(403).json({
        error: 'فصل ربط القناة الرسمية محصور بصلاحية المدير العام (SUPER_ADMIN) فقط.',
      });
    }
    const updated = await disconnectWhatsAppConnection(actor.profileId);
    await writeAuditLog({
      actorProfileId: actor.profileId,
      actorEmail: actor.email,
      actorRole: actor.roles.join(','),
      action: 'WHATSAPP_DISCONNECT',
      targetTable: 'whatsapp_connections',
      targetId: updated.id,
      metadata: { status: updated.status },
      ipAddress: req.ip,
    });
    return res.json({ connection: updated });
  },
);

whatsappRouter.get(
  '/templates',
  requireAuth,
  requirePermission('whatsapp.read'),
  async (_req, res) => {
    const templates = await listWhatsAppTemplates();
    res.json({ templates });
  },
);

const upsertTemplateSchema = z.object({
  key: z.string().trim().min(2).max(64).regex(/^[a-z0-9_]+$/),
  metaTemplateName: z.string().trim().min(2).max(120).regex(/^[a-z0-9_]+$/),
  category: z.enum(['UTILITY', 'MARKETING', 'AUTHENTICATION']).default('UTILITY'),
  language: z.string().trim().min(2).max(12).default('ar'),
  titleAr: z.string().trim().min(2).max(140),
  bodyAr: z.string().trim().min(4).max(1500),
  variables: z.array(z.string().trim().min(1).max(40)).default([]),
  metaStatus: z.enum(['LOCAL_DRAFT', 'PENDING', 'APPROVED', 'REJECTED']).default('LOCAL_DRAFT'),
  isActive: z.boolean().default(true),
});

whatsappRouter.put(
  '/templates',
  requireAuth,
  async (req: AuthRequest, res) => {
    const actor = req.actor!;
    if (
      !hasPermission(actor.roles, 'whatsapp.templates') &&
      !hasPermission(actor.roles, 'whatsapp.manage')
    ) {
      return res.status(403).json({ error: 'لا تملك صلاحية تعديل قوالب WhatsApp' });
    }
    const parsed = upsertTemplateSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'بيانات القالب غير صالحة', details: parsed.error.flatten() });
    }
    const template = await upsertWhatsAppTemplate({
      ...parsed.data,
      actorProfileId: actor.profileId,
    });
    await writeAuditLog({
      actorProfileId: actor.profileId,
      actorEmail: actor.email,
      actorRole: actor.roles.join(','),
      action: 'UPSERT_WHATSAPP_TEMPLATE',
      targetTable: 'whatsapp_message_templates',
      targetId: template.id,
      metadata: { key: template.key, metaStatus: template.metaStatus },
      ipAddress: req.ip,
    });
    return res.json({ template });
  },
);

whatsappRouter.get(
  '/conversations',
  requireAuth,
  requirePermission('whatsapp.read'),
  async (req, res) => {
    const statusParam = typeof req.query.status === 'string' ? req.query.status : 'all';
    const status =
      statusParam === 'new' || statusParam === 'open' || statusParam === 'closed'
        ? statusParam
        : 'all';
    const q = typeof req.query.q === 'string' ? req.query.q : undefined;
    const conversations = await listWhatsAppConversations({ status, q });
    res.json({ conversations });
  },
);

const ensureConversationSchema = z.object({
  phoneNumber: z.string().trim().min(7).max(25),
  customerId: z.string().uuid().optional().nullable(),
  orderId: z.string().uuid().optional().nullable(),
  customerName: z.string().trim().max(120).optional().nullable(),
});

whatsappRouter.post(
  '/conversations/open',
  requireAuth,
  requirePermission('whatsapp.send'),
  async (req, res) => {
    const parsed = ensureConversationSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'بيانات فتح المحادثة غير صالحة' });
    }
    const conv = await ensureConversationForPhone({
      phoneNumber: parsed.data.phoneNumber,
      customerId: parsed.data.customerId ?? null,
      orderId: parsed.data.orderId ?? null,
      customerName: parsed.data.customerName ?? null,
    });
    if (!conv) {
      return res.status(400).json({ error: 'تعذر فتح المحادثة لهذا الرقم' });
    }
    return res.json({ conversation: conv });
  },
);

whatsappRouter.get(
  '/conversations/:conversationId/messages',
  requireAuth,
  requirePermission('whatsapp.read'),
  async (req, res) => {
    if (!z.string().uuid().safeParse(req.params.conversationId).success) {
      return res.status(400).json({ error: 'معرف المحادثة غير صالح' });
    }
    const markRead = req.query.markRead !== 'false';
    const detail = await getConversationDetail(req.params.conversationId, markRead);
    if (!detail) return res.status(404).json({ error: 'المحادثة غير موجودة' });
    return res.json(detail);
  },
);

const replySchema = z.object({
  messageType: z.enum(['text', 'template', 'internal_note']),
  templateKey: z
    .enum([
      'order_created',
      'clothes_received',
      'processing_started',
      'cleaning_completed',
      'quality_passed',
      'order_ready',
      'out_for_delivery',
      'order_delivered',
      'payment_received',
      'balance_due',
      'invoice_sent',
      'service_rating',
    ])
    .optional(),
  variables: z.record(z.string(), z.string()).optional(),
  customText: z.string().max(1500).optional(),
  orderId: z.string().uuid().optional(),
});

whatsappRouter.post(
  '/conversations/:conversationId/reply',
  requireAuth,
  requirePermission('whatsapp.send'),
  async (req: AuthRequest, res) => {
    if (!z.string().uuid().safeParse(req.params.conversationId).success) {
      return res.status(400).json({ error: 'معرف المحادثة غير صالح' });
    }
    const parsed = replySchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'بيانات الرد غير صالحة', details: parsed.error.flatten() });
    }
    const result = await sendConversationReply({
      conversationId: req.params.conversationId,
      messageType: parsed.data.messageType,
      templateKey: parsed.data.templateKey,
      variables: parsed.data.variables,
      customText: parsed.data.customText,
      orderId: parsed.data.orderId,
      actorProfileId: req.actor!.profileId,
      staffName: req.actor!.fullName,
    });
    if (!result.ok) {
      return res.status(result.statusCode).json({ error: result.error, code: result.code });
    }
    await writeAuditLog({
      actorProfileId: req.actor!.profileId,
      actorEmail: req.actor!.email,
      actorRole: req.actor!.roles.join(','),
      action: 'WHATSAPP_INBOX_REPLY',
      targetTable: 'whatsapp_messages',
      targetId: result.message.id,
      metadata: {
        conversationId: req.params.conversationId,
        messageType: parsed.data.messageType,
        dispatched: result.dispatched,
      },
      ipAddress: req.ip,
    });
    return res.json(result);
  },
);

whatsappRouter.post(
  '/conversations/:conversationId/status',
  requireAuth,
  requirePermission('whatsapp.send'),
  async (req: AuthRequest, res) => {
    const status = req.body?.status;
    if (!['new', 'open', 'closed'].includes(status)) {
      return res.status(400).json({ error: 'حالة المحادثة غير صالحة' });
    }
    const [updated] = await db
      .update(whatsappConversations)
      .set({ status, updatedAt: new Date() })
      .where(eq(whatsappConversations.id, req.params.conversationId))
      .returning();
    if (!updated) return res.status(404).json({ error: 'المحادثة غير موجودة' });
    return res.json({ conversation: updated });
  },
);

const clickToChatSchema = z.object({
  phoneNumber: z.string().trim().min(7).max(25),
  messagePreview: z.string().trim().min(1).max(1500),
  customerId: z.string().uuid().optional(),
  orderId: z.string().uuid().optional(),
  conversationId: z.string().uuid().optional(),
  requestedStatus: z.enum(['click_to_chat', 'pending_manual']).optional(),
});

whatsappRouter.post(
  '/click-to-chat',
  requireAuth,
  requirePermission('whatsapp.send'),
  async (req: AuthRequest, res) => {
    const parsed = clickToChatSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'بيانات رابط المحادثة غير صالحة' });
    }
    const result = await logClickToChatAttempt({
      ...parsed.data,
      actorProfileId: req.actor!.profileId,
      staffName: req.actor!.fullName,
    });
    await writeAuditLog({
      actorProfileId: req.actor!.profileId,
      actorEmail: req.actor!.email,
      actorRole: req.actor!.roles.join(','),
      action: 'WHATSAPP_CLICK_TO_CHAT',
      targetTable: 'whatsapp_messages',
      targetId: result.logged.id,
      metadata: { status: result.logged.status },
      ipAddress: req.ip,
    });
    return res.json(result);
  },
);

whatsappRouter.get(
  '/outbox',
  requireAuth,
  requirePermission('whatsapp.read'),
  async (_req, res) => {
    const items = await listWhatsAppOutbox(60);
    res.json({ items });
  },
);

whatsappRouter.post(
  '/outbox/:outboxId/retry',
  requireAuth,
  requirePermission('whatsapp.manage'),
  async (req: AuthRequest, res) => {
    if (!z.string().uuid().safeParse(req.params.outboxId).success) {
      return res.status(400).json({ error: 'معرف الصندوق الصادر غير صالح' });
    }
    const item = await retryWhatsAppOutboxItem(req.params.outboxId);
    if (!item) return res.status(404).json({ error: 'السجل غير موجود' });
    await writeAuditLog({
      actorProfileId: req.actor!.profileId,
      actorEmail: req.actor!.email,
      actorRole: req.actor!.roles.join(','),
      action: 'WHATSAPP_OUTBOX_RETRY',
      targetTable: 'whatsapp_outbox',
      targetId: item.id,
      metadata: { status: item.status },
      ipAddress: req.ip,
    });
    return res.json({ item });
  },
);

const consentUpdateSchema = z.object({
  customerId: z.string().uuid().optional(),
  phoneNumber: z.string().trim().min(7).max(25),
  utilityOptIn: z.boolean().optional(),
  marketingOptIn: z.boolean().optional(),
});

whatsappRouter.post(
  '/consents',
  requireAuth,
  requirePermission('whatsapp.send'),
  async (req: AuthRequest, res) => {
    const parsed = consentUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'بيانات الموافقة غير صالحة' });
    }
    const consent = await upsertWhatsAppConsent({
      ...parsed.data,
      actorProfileId: req.actor!.profileId,
    });
    await writeAuditLog({
      actorProfileId: req.actor!.profileId,
      actorEmail: req.actor!.email,
      actorRole: req.actor!.roles.join(','),
      action: 'UPDATE_WHATSAPP_CONSENT',
      targetTable: 'whatsapp_customer_consents',
      targetId: consent.id,
      metadata: { marketingOptIn: consent.marketingOptIn, utilityOptIn: consent.utilityOptIn },
      ipAddress: req.ip,
    });
    return res.json({ consent });
  },
);

whatsappRouter.get(
  '/messages',
  requireAuth,
  requirePermission('whatsapp.read'),
  async (req, res) => {
    const orderId =
      typeof req.query.orderId === 'string' && z.string().uuid().safeParse(req.query.orderId).success
        ? req.query.orderId
        : undefined;
    const customerId =
      typeof req.query.customerId === 'string' && z.string().uuid().safeParse(req.query.customerId).success
        ? req.query.customerId
        : undefined;
    const phoneNumber =
      typeof req.query.phoneNumber === 'string' && req.query.phoneNumber.trim().length >= 5
        ? req.query.phoneNumber.trim()
        : undefined;
    const limitParam = Number(req.query.limit);
    const limitCount =
      Number.isInteger(limitParam) && limitParam > 0 && limitParam <= 200 ? limitParam : 100;

    const messages = await listRecentWhatsAppMessages(limitCount, {
      orderId,
      customerId,
      phoneNumber,
    });
    res.json({ messages });
  },
);

const sendSchema = z.object({
  customerId: z.string().uuid().optional(),
  orderId: z.string().uuid().optional(),
  phoneNumber: z.string().min(7).max(25),
  messageType: z.enum(['template', 'text', 'document']),
  templateKey: z
    .enum([
      'order_created',
      'clothes_received',
      'processing_started',
      'cleaning_completed',
      'quality_passed',
      'order_ready',
      'out_for_delivery',
      'order_delivered',
      'payment_received',
      'balance_due',
      'invoice_sent',
      'service_rating',
    ])
    .optional(),
  variables: z.record(z.string(), z.string()).optional(),
  customText: z.string().max(1500).optional(),
});

whatsappRouter.post(
  '/preview',
  requireAuth,
  requirePermission('whatsapp.send'),
  (req, res) => {
    const parsed = sendSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'بيانات المعاينة غير مكتملة', details: parsed.error.flatten() });
    }
    if (parsed.data.messageType === 'template' && parsed.data.templateKey) {
      const preview = renderWhatsAppTemplatePreview(parsed.data.templateKey, parsed.data.variables);
      return res.json({
        templateName: preview.template.metaTemplateName,
        renderedText: preview.renderedText,
      });
    }
    return res.json({ renderedText: parsed.data.customText || '' });
  },
);

whatsappRouter.post(
  '/send',
  requireAuth,
  requirePermission('whatsapp.send'),
  async (req: AuthRequest, res) => {
    const parsed = sendSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'بيانات الإرسال غير صالحة', details: parsed.error.flatten() });
    }

    const result = await sendWhatsAppMessage({
      ...parsed.data,
      senderType: 'staff',
      staffName: req.actor!.fullName,
      createdByProfileId: req.actor!.profileId,
    });

    await writeAuditLog({
      actorProfileId: req.actor!.profileId,
      actorEmail: req.actor!.email,
      actorRole: req.actor!.roles.join(','),
      action: 'WHATSAPP_SEND_ATTEMPT',
      targetTable: 'whatsapp_messages',
      targetId: result.message.id,
      metadata: {
        configured: result.configured,
        dispatched: result.dispatched,
        status: result.status,
      },
      ipAddress: req.ip,
    });

    return res.status(200).json(result);
  },
);
