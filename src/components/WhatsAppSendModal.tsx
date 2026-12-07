import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  MessageCircle,
  Send,
  X,
} from 'lucide-react';
import { apiRequest } from '../lib/apiClient.ts';
import { useI18n } from '../lib/i18n.tsx';

export interface WhatsAppTemplateInfo {
  key: string;
  metaTemplateName: string;
  titleAr: string;
  bodyAr: string;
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
  const { t } = useI18n();
  const [phone, setPhone] = useState(phoneNumber);
  const [mode, setMode] = useState<'template' | 'text'>(
    defaultMode ?? (initialCustomText ? 'text' : 'template'),
  );
  const [templateKey, setTemplateKey] = useState(defaultTemplateKey);
  const [customText, setCustomText] = useState(initialCustomText || '');
  const [previewText, setPreviewText] = useState(initialCustomText || '');
  const [templates, setTemplates] = useState<WhatsAppTemplateInfo[]>([]);
  const [configured, setConfigured] = useState<boolean>(false);
  const [missingFields, setMissingFields] = useState<string[]>([]);
  const [sending, setSending] = useState(false);
  const [copied, setCopied] = useState(false);
  const [resultMsg, setResultMsg] = useState<{ type: 'ok' | 'warn' | 'err'; text: string } | null>(null);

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
      missingFields: string[];
      templates: WhatsAppTemplateInfo[];
    }>('/api/whatsapp/status', { requireAuthToken: true })
      .then((res) => {
        setConfigured(res.isConfigured);
        setMissingFields(res.missingFields);
        setTemplates(res.templates);
      })
      .catch(() => {
        setConfigured(false);
      });
  }, [open, phoneNumber, defaultTemplateKey, defaultMode, initialCustomText]);

  useEffect(() => {
    if (!open) return;
    if (mode === 'text') {
      setPreviewText(customText);
      return;
    }
    const mergedVars: Record<string, string> = {
      customer_name: customerName || 'العميل الكريم',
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

  if (!open) return null;

  const normalizedPhoneDigits = (() => {
    const raw = (phone || '').replace(/[^0-9]/g, '');
    if (raw.startsWith('07')) return `964${raw.slice(1)}`;
    if (raw.startsWith('00964')) return raw.slice(2);
    return raw;
  })();

  const waDirectHref = `https://wa.me/${normalizedPhoneDigits}?text=${encodeURIComponent(previewText || customText || '')}`;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(previewText || customText || '');
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    setSending(true);
    setResultMsg(null);
    try {
      const mergedVars: Record<string, string> = {
        customer_name: customerName || 'العميل الكريم',
        order_number: orderNumber || '—',
        ...variables,
      };
      const res = await apiRequest<{
        configured: boolean;
        dispatched: boolean;
        status: string;
        missingFields?: string[];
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
          customText: mode === 'text' ? customText : undefined,
        }),
      });

      if (!res.configured) {
        setResultMsg({
          type: 'warn',
          text: t(
            'تم توثيق الرسالة في سجل النظام. يمكنك الضغط على "فتح في واتساب" للإرسال المباشر فوراً من تطبيق واتساب، أو ضبط مفاتيح Meta API لاحقاً.',
            'Message logged. Use "Open in WhatsApp" to send directly now, or configure Meta Cloud API keys later.',
          ),
        });
      } else if (res.dispatched) {
        setResultMsg({
          type: 'ok',
          text: t('تم إرسال رسالة WhatsApp بنجاح عبر Meta Cloud API', 'WhatsApp message sent via Meta Cloud API'),
        });
      } else {
        setResultMsg({
          type: 'err',
          text: t('تعذر الإرسال عبر Meta Cloud API — يمكنك استخدام رابط الإرسال المباشر أدناه', 'Failed via Meta API — use direct WhatsApp link below'),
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

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-950/50 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-xl rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <MessageCircle className="h-5 w-5 text-emerald-600" />
            <h2 className="text-base font-bold text-slate-950">
              {t('إرسال إشعار WhatsApp للعميل', 'Send Customer WhatsApp Notification')}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('إغلاق', 'Close')}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {!configured && (
          <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
            <div>
              <p className="font-semibold">
                {t('Meta Cloud API غير مهيأ — يتوفر الإرسال المباشر عبر واتساب', 'Meta Cloud API Not Configured — Direct WhatsApp Link Available')}
              </p>
              <p className="mt-0.5 text-amber-800">
                {t(
                  `مفاتيح الربط التلقائي غير مضافة (${missingFields.join('، ')}). الرسالة الكاملة جاهزة تلقائياً للإرسال الفوري عبر تطبيق واتساب أو النسخ.`,
                  `Missing Meta credentials (${missingFields.join(', ')}). Full message is ready for direct WhatsApp send or copy.`,
                )}
              </p>
            </div>
          </div>
        )}

        <form onSubmit={handleSend} className="mt-4 space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700">
              {t('رقم هاتف المستلم', 'Recipient Phone')}
            </label>
            <input
              required
              dir="ltr"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-sm focus:border-blue-600 focus:outline-none"
            />
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setMode('text')}
              className={`flex-1 rounded-xl border py-2 text-xs font-semibold transition-colors ${
                mode === 'text'
                  ? 'border-blue-600 bg-blue-50 text-blue-700'
                  : 'border-slate-200 text-slate-600'
              }`}
            >
              {t('رسالة تفاصيل الطلب الكاملة', 'Full Order Message')}
            </button>
            <button
              type="button"
              onClick={() => setMode('template')}
              className={`flex-1 rounded-xl border py-2 text-xs font-semibold transition-colors ${
                mode === 'template'
                  ? 'border-blue-600 bg-blue-50 text-blue-700'
                  : 'border-slate-200 text-slate-600'
              }`}
            >
              {t('قالب عربي معتمد (12 قالب)', 'Approved Template')}
            </button>
          </div>

          {mode === 'template' ? (
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                {t('اختر القالب', 'Select Template')}
              </label>
              <select
                value={templateKey}
                onChange={(e) => setTemplateKey(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
              >
                {templates.map((tpl) => (
                  <option key={tpl.key} value={tpl.key}>
                    {tpl.titleAr} ({tpl.metaTemplateName})
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                {t('نص الرسالة التلقائي الكامل (قابل للتعديل)', 'Auto-Generated Full Message (Editable)')}
              </label>
              <textarea
                required
                rows={7}
                value={customText}
                onChange={(e) => setCustomText(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 p-3 text-xs leading-relaxed focus:border-blue-600 focus:outline-none"
              />
            </div>
          )}

          {mode === 'template' && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <p className="text-[11px] font-semibold text-slate-500">
                {t('معاينة الرسالة:', 'Message Preview:')}
              </p>
              <p className="mt-1 whitespace-pre-wrap text-xs leading-relaxed text-slate-800">
                {previewText || '—'}
              </p>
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
              <a
                href={waDirectHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-600 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                <span>{t('فتح في واتساب', 'Open in WhatsApp')}</span>
              </a>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                {t('إغلاق', 'Close')}
              </button>
              <button
                type="submit"
                disabled={sending}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
              >
                <Send className="h-3.5 w-3.5" />
                <span>{sending ? t('جارٍ التسجيل...', 'Sending...') : t('توثيق وإرسال API', 'Log & Send API')}</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
