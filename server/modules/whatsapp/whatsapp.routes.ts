import express, { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requirePermission, type AuthRequest } from '../../middleware/auth.ts';
import { writeAuditLog } from '../../utils/audit.ts';
import { getWhatsAppConfig } from './whatsapp.config.ts';
import { renderWhatsAppTemplatePreview, WHATSAPP_TEMPLATES } from './whatsapp.templates.ts';
import {
  getOrCreateWhatsAppSettings,
  listRecentWhatsAppMessages,
  processWhatsAppWebhook,
  sendWhatsAppMessage,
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

whatsappRouter.get(
  '/status',
  requireAuth,
  requirePermission('whatsapp.read'),
  async (_req, res) => {
    const cfg = getWhatsAppConfig();
    const settings = await getOrCreateWhatsAppSettings();
    res.json({
      isConfigured: cfg.isConfigured,
      statusLabel: cfg.isConfigured ? 'Configured' : 'WhatsApp API: Not Configured',
      missingFields: cfg.missingFields,
      graphApiVersion: cfg.graphApiVersion,
      templates: WHATSAPP_TEMPLATES,
      settings,
    });
  },
);

whatsappRouter.get(
  '/messages',
  requireAuth,
  requirePermission('whatsapp.read'),
  async (req, res) => {
    const orderId = typeof req.query.orderId === 'string' && z.string().uuid().safeParse(req.query.orderId).success
      ? req.query.orderId
      : undefined;
    const customerId = typeof req.query.customerId === 'string' && z.string().uuid().safeParse(req.query.customerId).success
      ? req.query.customerId
      : undefined;
    const phoneNumber = typeof req.query.phoneNumber === 'string' && req.query.phoneNumber.trim().length >= 5
      ? req.query.phoneNumber.trim()
      : undefined;
    const limitParam = Number(req.query.limit);
    const limitCount = Number.isInteger(limitParam) && limitParam > 0 && limitParam <= 200 ? limitParam : 100;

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
  channelMode: z.enum(['auto', 'whatsapp_web_qr']).optional(),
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
