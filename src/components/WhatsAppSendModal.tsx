import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Inbox,
  MessageCircle,
  RefreshCw,
  Send,
  ShieldCheck,
  X,
} from 'lucide-react';
import { apiRequest } from '../lib/apiClient.ts';
import { useI18n } from '../lib/i18n.tsx';
import { buildClickToChatUrl } from '../lib/whatsappSession.ts';
import { formatBaghdadDateTime, normalizePhoneDigits } from '../utils/domainRules.ts';

export interface WhatsAppTemplateInfo {
  key: string;
  metaTemplateName: string;
  titleAr: string;
  bodyAr: string;
}

interface ThreadMessageRow {
  id: string;
  direction: string;
  eventType: string | null;
  phoneNumber: string;
  messageType: string;
  templateName: string | null;
  payloadPreview: string;
  status: string;
  errorMessage: string | null;
  staffName?: string | null;
  createdAt: string;
}

interface WhatsAppSendModalProps {
  open: boolean;
  onClose: () => void;
  phoneNumber: string;
  customerId?: string;
  orderId?: string;
  customerName?: string;
  orderNumber?: string;
  defaultTemplateKey?: string;
  defaultMode?: 'template' | 'text';
  initialCustomText?: string;
  variables?: Record<string, string>;
}

export const WhatsAppSendModal: React.FC<WhatsAppSendModalProps> = ({
  open,
  onClose,
  phoneNumber,
  customerId,
  orderId,
  customerName,
  orderNumber,
  defaultTemplateKey = 'order_created',
  defaultMode,
  initialCustomText,
  variables = {},
}) => {
  const { t, locale } = useI18n();
  const [phone, setPhone] = useState(phoneNumber);
  const [mode, setMode] = useState<'template' | 'text'>(
    defaultMode ?? (initialCustomText ? 'text' : 'template'),
  );
  const [templateKey, setTemplateKey] = useState(defaultTemplateKey);
  const [customText, setCustomText] = useState(initialCustomText || '');
  const [previewText, setPreviewText] = useState(initialCustomText || '');
  const [templates, setTemplates] = useState<WhatsAppTemplateInfo[]>([]);
  const [configured, setConfigured] = useState<boolean>(false);
  const [coexistenceSummary, setCoexistenceSummary] = useState<string>('');
  const [sending, setSending] = useState(false);
  const [copied, setCopied] = useState(false);
  const [resultMsg, setResultMsg] = useState<{ type: 'ok' | 'warn' | 'err'; text: string } | null>(null);

  const [threadMessages, setThreadMessages] = useState<ThreadMessageRow[]>([]);
  const [loadingThread, setLoadingThread] = useState(false);

  const loadThread = useCallback(async () => {
    if (!open) return;
    setLoadingThread(true);
    try {
      const qs = new URLSearchParams({ limit: '20' });
      if (orderId) qs.set('orderId', orderId);
      else if (customerId) qs.set('customerId', customerId);
      else if (phoneNumber) qs.set('phoneNumber', phoneNumber);

      const res = await apiRequest<{ messages: ThreadMessageRow[] }>(
        `/api/whatsapp/messages?${qs.toString()}`,
        { requireAuthToken: true },
      );
      setThreadMessages([...(res.messages ?? [])].reverse());
    } catch {
      setThreadMessages([]);
    } finally {
      setLoadingThread(false);
    }
  }, [open, orderId, customerId, phoneNumber]);

  useEffect(() => {
    if (!open) return;
    setPhone(phoneNumber);
    setTemplateKey(defaultTemplateKey);
    const nextMode = defaultMode ?? (initialCustomText ? 'text' : 'template');
    setMode(nextMode);
    if (initialCustomText) {
      setCustomText(initialCustomText);
      setPreviewText(initialCustomText);
    } else {
      setCustomText('');
    }
    setResultMsg(null);
    setCopied(false);

    apiRequest<{
      isConfigured: boolean;
      templates: WhatsAppTemplateInfo[];
      coexistence?: { summaryAr?: string };
    }>('/api/whatsapp/status', { requireAuthToken: true })
      .then((res) => {
        setConfigured(res.isConfigured);
        setTemplates(res.templates ?? []);
        setCoexistenceSummary(res.coexistence?.summaryAr ?? '');
      })
      .catch(() => {
        setConfigured(false);
      });

    void loadThread();
  }, [open, phoneNumber, defaultTemplateKey, defaultMode, initialCustomText, loadThread]);

  useEffect(() => {
    if (!open) return;
    if (mode === 'text') {
      setPreviewText(customText);
      return;
    }
    const mergedVars: Record<string, string> = {
      customerName: customerName || 'العميل الكريم',
      customer_name: customerName || 'العميل الكريم',
      orderNumber: orderNumber || '—',
      order_number: orderNumber || '—',
      ...variables,
    };

    apiRequest<{ renderedText: string }>('/api/whatsapp/preview', {
      method: 'POST',
      requireAuthToken: true,
      body: JSON.stringify({
        phoneNumber: phone || '+9647700000000',
        messageType: 'template',
        templateKey,
        variables: mergedVars,
      }),
    })
      .then((res) => setPreviewText(res.renderedText))
      .catch(() => setPreviewText(''));
  }, [open, mode, templateKey, customText, phone, customerName, orderNumber, variables]);

  const effectiveMessage = useMemo(
    () => (mode === 'text' ? customText : previewText) || '',
    [mode, customText, previewText],
  );

  if (!open) return null;

  const waDispatchHref = buildClickToChatUrl(phone, effectiveMessage);
  const hasValidRecipient = normalizePhoneDigits(phone).length >= 7 && effectiveMessage.trim().length > 0;

  const inboxQuery = new URLSearchParams();
  if (phone) inboxQuery.set('phone', phone);
  if (customerId) inboxQuery.set('customerId', customerId);
  if (orderId) inboxQuery.set('orderId', orderId);
  const inboxHref = `/admin/whatsapp-inbox?${inboxQuery.toString()}`;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(effectiveMessage);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleOfficialSend = async (e: React.FormEvent) => {
    e.preventDefault();
    setSending(true);
    setResultMsg(null);
    try {
      const mergedVars: Record<string, string> = {
        customerName: customerName || 'العميل الكريم',
        customer_name: customerName || 'العميل الكريم',
        orderNumber: orderNumber || '—',
        order_number: orderNumber || '—',
        ...variables,
      };
      const res = await apiRequest<{
        configured: boolean;
        dispatched: boolean;
        status: string;
      }>('/api/whatsapp/send', {
        method: 'POST',
        requireAuthToken: true,
        body: JSON.stringify({
          customerId,
          orderId,
          phoneNumber: phone,
          messageType: mode,
          templateKey: mode === 'template' ? templateKey : undefined,
          variables: mergedVars,
          customText: mode === 'text' ? customText : previewText,
        }),
      });

      await loadThread();

      if (res.dispatched) {
        setResultMsg({
          type: 'ok',
          text: t('تم إرسال الرسالة بنجاح عبر Meta Cloud API الرسمي.', 'Sent successfully via official Meta Cloud API.'),
        });
      } else {
        setResultMsg({
          type: 'warn',
          text: t(
            `القناة الرسمية غير مهيأة بالكامل بعد (الحالة: ${res.status}). يمكنك استخدام زر فتح المحادثة اليدوي (wa.me) أدناه لإتمام الإرسال يدوياً.`,
            `Cloud API not fully active (status: ${res.status}). Use manual Click-to-Chat below.`,
          ),
        });
      }
    } catch (err) {
      setResultMsg({
        type: 'err',
        text: err instanceof Error ? err.message : t('حدث خطأ أثناء الإرسال', 'Send failed'),
      });
    } finally {
      setSending(false);
    }
  };

  const handleClickToChatLog = async (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (!hasValidRecipient) {
      e.preventDefault();
      setResultMsg({
        type: 'err',
        text: t('يرجى إدخال رقم هاتف صحيح ونص الرسالة أولاً.', 'Enter valid recipient phone and message text.'),
      });
      return;
    }
    try {
      const res = await apiRequest<{ warningAr: string }>('/api/whatsapp/click-to-chat', {
        method: 'POST',
        requireAuthToken: true,
        body: JSON.stringify({
          phoneNumber: phone,
          messagePreview: effectiveMessage,
          customerId,
          orderId,
          requestedStatus: 'click_to_chat',
        }),
      });
      setResultMsg({
        type: 'warn',
        text: res.warningAr,
      });
      await loadThread();
    } catch {
      // Keep wa.me launch working even if logging encounters a transient error
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-950/55 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
    >
      <div className="my-auto w-full max-w-2xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        {/* Official WhatsApp Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-emerald-700/20 bg-emerald-700 px-5 py-3.5 text-white">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/15">
              <MessageCircle className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold">
                {t('مراسلة WhatsApp الرسمية — غيمة لوندري', 'Official WhatsApp Dispatch — Ghayma Laundry')}
              </h2>
              <p className="text-[11px] text-emerald-100">
                {customerName ? `${customerName}` : t('العميل', 'Customer')}
                {orderNumber ? ` · ${orderNumber}` : ''}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold ${
                configured ? 'bg-emerald-900/60 text-emerald-100' : 'bg-amber-900/60 text-amber-100'
              }`}
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>{configured ? t('Cloud API جاهز', 'Cloud API Active') : t('ربط Cloud API قيد الإعداد', 'Cloud API Pending')}</span>
            </span>

            <Link
              to={inboxHref}
              onClick={onClose}
              className="inline-flex items-center gap-1 rounded-lg bg-white/15 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-white/25"
            >
              <Inbox className="h-3.5 w-3.5" />
              <span>{t('فتح صندوق الوارد', 'Open Inbox')}</span>
            </Link>

            <button
              type="button"
              onClick={onClose}
              aria-label={t('إغلاق', 'Close')}
              className="rounded-lg p-1.5 text-emerald-100 hover:bg-white/15"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="max-h-[82vh] space-y-4 overflow-y-auto p-5">
          {!configured && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-950">
              <div className="flex items-start gap-2">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                <div className="space-y-1">
                  <p className="font-bold">
                    {t('القناة الرسمية غير مهيأة للإرسال الآلي بعد — يتوفر الإرسال اليدوي الصريح (wa.me)', 'Official API Not Configured — Manual Click-to-Chat Available')}
                  </p>
                  {coexistenceSummary && <p className="text-[11px] text-amber-900 leading-relaxed">{coexistenceSummary}</p>}
                  <Link to="/admin/whatsapp" onClick={onClose} className="inline-flex items-center gap-1 font-bold text-blue-700 hover:underline">
                    <span>{t('إدارة ربط Meta WhatsApp ووضع التعايش', 'Configure Meta WhatsApp & Coexistence')}</span>
                  </Link>
                </div>
              </div>
            </div>
          )}

          {/* Conversation Thread */}
          <div className="space-y-2.5 rounded-xl border border-slate-200 bg-[#efeae2]/45 p-3.5">
            <div className="flex items-center justify-between text-[11px] font-bold text-slate-700">
              <span>{t('سجل الرسائل المرتبطة داخل النظام', 'In-System Message Thread')}</span>
              <button
                type="button"
                onClick={() => void loadThread()}
                className="inline-flex items-center gap-1 text-blue-700 hover:underline"
              >
                <RefreshCw className={`h-3 w-3 ${loadingThread ? 'animate-spin' : ''}`} />
                <span>{t('تحديث', 'Refresh')}</span>
              </button>
            </div>

            {threadMessages.length === 0 ? (
              <p className="py-3 text-center text-[11px] text-slate-500">
                {t('لا توجد رسائل مسجلة لهذا الطلب/العميل بعد.', 'No recorded messages yet.')}
              </p>
            ) : (
              <div className="max-h-40 space-y-2 overflow-y-auto pe-1">
                {threadMessages.map((msg) => {
                  const isInbound = msg.direction === 'inbound';
                  return (
                    <div key={msg.id} className={`flex ${isInbound ? 'justify-start' : 'justify-end'}`}>
                      <div
                        className={`max-w-[85%] rounded-xl px-3 py-2 text-xs shadow-2xs ${
                          isInbound
                            ? 'border border-slate-200 bg-white text-slate-900'
                            : 'border border-emerald-200 bg-emerald-100 text-slate-900'
                        }`}
                      >
                        <p className="whitespace-pre-wrap leading-relaxed">{msg.payloadPreview}</p>
                        <div className="mt-1 flex items-center justify-between gap-3 text-[10px] text-slate-500">
                          <span className="font-mono">{msg.status}</span>
                          <span>{formatBaghdadDateTime(msg.createdAt, locale)}</span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Message Form */}
          <form onSubmit={handleOfficialSend} className="space-y-3.5">
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                {t('رقم هاتف العميل', 'Recipient Phone')}
              </label>
              <input
                required
                dir="ltr"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-sm focus:border-emerald-600 focus:outline-none"
              />
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setMode('text')}
                className={`flex-1 rounded-xl border py-2 text-xs font-semibold transition-colors ${
                  mode === 'text'
                    ? 'border-emerald-600 bg-emerald-50 text-emerald-800'
                    : 'border-slate-200 text-slate-600'
                }`}
              >
                {t('رسالة نصية كاملة (قابلة للتعديل)', 'Custom Text Message')}
              </button>
              <button
                type="button"
                onClick={() => setMode('template')}
                className={`flex-1 rounded-xl border py-2 text-xs font-semibold transition-colors ${
                  mode === 'template'
                    ? 'border-emerald-600 bg-emerald-50 text-emerald-800'
                    : 'border-slate-200 text-slate-600'
                }`}
              >
                {t('قالب عربي معتمد', 'Approved Template')}
              </button>
            </div>

            {mode === 'template' ? (
              <div className="space-y-2.5">
                <select
                  value={templateKey}
                  onChange={(e) => setTemplateKey(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
                >
                  {templates.map((tpl) => (
                    <option key={tpl.key} value={tpl.key}>
                      {tpl.titleAr} ({tpl.metaTemplateName})
                    </option>
                  ))}
                </select>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <p className="text-[11px] font-semibold text-slate-500">
                    {t('معاينة الرسالة:', 'Message Preview:')}
                  </p>
                  <p className="mt-1 whitespace-pre-wrap text-xs leading-relaxed text-slate-800">
                    {previewText || '—'}
                  </p>
                </div>
              </div>
            ) : (
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  {t('نص الرسالة', 'Message Text')}
                </label>
                <textarea
                  required
                  rows={5}
                  value={customText}
                  onChange={(e) => setCustomText(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 p-3 text-xs leading-relaxed focus:border-emerald-600 focus:outline-none"
                />
              </div>
            )}

            {resultMsg && (
              <div
                className={`flex items-start gap-2 rounded-xl border p-3 text-xs ${
                  resultMsg.type === 'ok'
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                    : resultMsg.type === 'warn'
                      ? 'border-amber-200 bg-amber-50 text-amber-900'
                      : 'border-red-200 bg-red-50 text-red-800'
                }`}
              >
                {resultMsg.type === 'ok' ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                ) : (
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                )}
                <span>{resultMsg.text}</span>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopy}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                  <span>{copied ? t('تم النسخ', 'Copied') : t('نسخ النص', 'Copy')}</span>
                </button>

                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  {t('إغلاق', 'Close')}
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {configured && (
                  <button
                    type="submit"
                    disabled={sending || !hasValidRecipient}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
                  >
                    <Send className="h-3.5 w-3.5" />
                    <span>{sending ? t('جارٍ الإرسال...', 'Sending...') : t('إرسال عبر Meta Cloud API', 'Send Meta API')}</span>
                  </button>
                )}

                <a
                  href={waDispatchHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => void handleClickToChatLog(e)}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold text-white transition-colors ${
                    hasValidRecipient
                      ? 'bg-emerald-600 hover:bg-emerald-700'
                      : 'pointer-events-none bg-emerald-600/50'
                  }`}
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  <span>{t('فتح محادثة يدوية (wa.me)', 'Manual Click-to-Chat (wa.me)')}</span>
                </a>
              </div>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};
