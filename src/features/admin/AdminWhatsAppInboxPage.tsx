import React, { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Clock,
  ExternalLink,
  FileText,
  Inbox,
  MessageCircle,
  Plus,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  StickyNote,
  User,
} from 'lucide-react';
import { PageTransition } from '../../components/MotionPrimitives.tsx';
import { apiRequest } from '../../lib/apiClient.ts';
import { useI18n } from '../../lib/i18n.tsx';
import { isSupabaseClientConfigured, supabase } from '../../lib/supabase.ts';
import { buildClickToChatUrl } from '../../lib/whatsappSession.ts';
import { formatBaghdadDateTime, formatIqd, normalizePhoneDigits } from '../../utils/domainRules.ts';

interface ConversationSummary {
  id: string;
  phoneNumber: string;
  customerId: string | null;
  orderId: string | null;
  customerFullName: string;
  customerCode: string | null;
  customerLoyalty: number;
  latestOrderNumber: string | null;
  latestOrderStatus: string | null;
  latestOrderTotal: number | null;
  status: 'new' | 'open' | 'closed';
  unreadCount: number;
  lastCustomerMessageAt: string | null;
  lastMessagePreview: string | null;
  lastMessageDirection: string | null;
  lastMessageAt: string | null;
  withinServiceWindow: boolean;
  serviceWindowRemainingMinutes: number;
}

interface ConversationDetailPayload {
  conversation: ConversationSummary & {
    serviceWindowExpiresAt: string | null;
  };
  customer: {
    id: string;
    customerCode: string;
    fullName: string;
    primaryPhone: string;
    loyaltyPoints: number;
  } | null;
  recentOrders: Array<{
    id: string;
    orderNumber: string;
    status: string;
    totalIqd: number;
    remainingIqd: number;
    createdAt: string;
  }>;
  consent: {
    id: string;
    utilityOptIn: boolean;
    marketingOptIn: boolean;
    updatedAt: string;
  } | null;
  messages: Array<{
    id: string;
    direction: 'inbound' | 'outbound';
    senderType: string | null;
    staffName: string | null;
    messageType: string;
    templateName: string | null;
    payloadPreview: string;
    status: string;
    windowType: string | null;
    isInternalNote: boolean;
    errorMessage: string | null;
    createdAt: string;
  }>;
}

interface WhatsAppTemplateOption {
  key: string;
  metaTemplateName: string;
  titleAr: string;
  bodyAr: string;
}

export const AdminWhatsAppInboxPage: React.FC = () => {
  const { t, locale } = useI18n();
  const qc = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();

  const [statusFilter, setStatusFilter] = useState<'all' | 'new' | 'open' | 'closed'>('all');
  const [searchQ, setSearchQ] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [composerMode, setComposerMode] = useState<'text' | 'template' | 'internal_note'>('text');
  const [replyText, setReplyText] = useState('');
  const [selectedTemplateKey, setSelectedTemplateKey] = useState('order_ready');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'warn' | 'err'; text: string } | null>(null);

  // Quick start new conversation
  const [newPhone, setNewPhone] = useState('');
  const [showNewForm, setShowNewForm] = useState(false);

  const { data: statusData } = useQuery<{
    isConfigured: boolean;
    templates: WhatsAppTemplateOption[];
  }>({
    queryKey: ['whatsapp-status'],
    queryFn: () => apiRequest('/api/whatsapp/status', { requireAuthToken: true }),
  });

  const { data: convListData, isLoading: loadingList, refetch: refetchList } = useQuery<{
    conversations: ConversationSummary[];
  }>({
    queryKey: ['whatsapp-conversations', statusFilter, searchQ],
    queryFn: () => {
      const qs = new URLSearchParams({ status: statusFilter });
      if (searchQ.trim()) qs.set('q', searchQ.trim());
      return apiRequest(`/api/whatsapp/conversations?${qs.toString()}`, { requireAuthToken: true });
    },
    refetchInterval: 10_000,
  });

  const { data: detailData, refetch: refetchDetail } = useQuery<ConversationDetailPayload>({
    queryKey: ['whatsapp-conversation-detail', selectedId],
    enabled: Boolean(selectedId),
    queryFn: () =>
      apiRequest(`/api/whatsapp/conversations/${selectedId}/messages`, { requireAuthToken: true }),
    refetchInterval: 10_000,
  });

  // Auto-open conversation if deep-linked via ?phone=...&customerId=...&orderId=...
  useEffect(() => {
    const phoneParam = searchParams.get('phone');
    if (!phoneParam) return;

    const customerIdParam = searchParams.get('customerId');
    const orderIdParam = searchParams.get('orderId');

    apiRequest<{ conversation: { id: string } }>('/api/whatsapp/conversations/open', {
      method: 'POST',
      requireAuthToken: true,
      body: JSON.stringify({
        phoneNumber: phoneParam,
        customerId: customerIdParam || undefined,
        orderId: orderIdParam || undefined,
      }),
    })
      .then((res) => {
        setSelectedId(res.conversation.id);
        setSearchParams({}, { replace: true });
        void qc.invalidateQueries({ queryKey: ['whatsapp-conversations'] });
      })
      .catch(() => {});
  }, [searchParams, setSearchParams, qc]);

  // Select first conversation automatically if none chosen
  useEffect(() => {
    if (!selectedId && convListData?.conversations?.length) {
      setSelectedId(convListData.conversations[0].id);
    }
  }, [selectedId, convListData?.conversations]);

  // Default to template mode automatically if outside 24h customer service window
  useEffect(() => {
    if (!detailData?.conversation) return;
    if (!detailData.conversation.withinServiceWindow && composerMode === 'text') {
      setComposerMode('template');
    }
  }, [detailData?.conversation?.id, detailData?.conversation?.withinServiceWindow]);

  // Supabase Realtime subscription when client Realtime keys are available (polling fallback runs alongside)
  useEffect(() => {
    const sb = supabase;
    if (!isSupabaseClientConfigured || !sb) return;
    const channel = sb
      .channel('whatsapp-inbox-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'whatsapp_messages' }, () => {
        void refetchList();
        if (selectedId) void refetchDetail();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'whatsapp_conversations' }, () => {
        void refetchList();
      })
      .subscribe();

    return () => {
      void sb.removeChannel(channel);
    };
  }, [selectedId, refetchList, refetchDetail]);

  const openNewConvMutation = useMutation({
    mutationFn: () =>
      apiRequest<{ conversation: { id: string } }>('/api/whatsapp/conversations/open', {
        method: 'POST',
        requireAuthToken: true,
        body: JSON.stringify({ phoneNumber: newPhone }),
      }),
    onSuccess: (res) => {
      setShowNewForm(false);
      setNewPhone('');
      setSelectedId(res.conversation.id);
      void refetchList();
    },
    onError: (err: unknown) => {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Failed to open chat' });
    },
  });

  const replyMutation = useMutation({
    mutationFn: () =>
      apiRequest<{ dispatched: boolean; configured: boolean; status?: string }>(
        `/api/whatsapp/conversations/${selectedId}/reply`,
        {
          method: 'POST',
          requireAuthToken: true,
          body: JSON.stringify({
            messageType: composerMode,
            templateKey: composerMode === 'template' ? selectedTemplateKey : undefined,
            variables: {
              customerName: detailData?.customer?.fullName || detailData?.conversation.customerFullName || 'عميلنا الكريم',
              orderNumber: detailData?.recentOrders[0]?.orderNumber || '—',
            },
            customText: composerMode !== 'template' ? replyText : undefined,
            orderId: detailData?.recentOrders[0]?.id,
          }),
        },
      ),
    onSuccess: (res) => {
      setReplyText('');
      void refetchDetail();
      void refetchList();
      if (composerMode === 'internal_note') {
        setFeedback({ type: 'ok', text: t('تم حفظ الملاحظة الداخلية للفريق.', 'Internal note saved.') });
      } else if (res.dispatched) {
        setFeedback({ type: 'ok', text: t('تم الإرسال عبر Meta Cloud API.', 'Sent via Meta Cloud API.') });
      } else {
        setFeedback({
          type: 'warn',
          text: t('تم التوثيق في السجل (Cloud API غير مهيأ — يمكنك الإرسال يدوياً عبر wa.me).', 'Logged in thread (API unconfigured — use wa.me fallback if needed).'),
        });
      }
    },
    onError: (err: unknown) => {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Reply failed' });
    },
  });

  const statusMutation = useMutation({
    mutationFn: (nextStatus: 'new' | 'open' | 'closed') =>
      apiRequest(`/api/whatsapp/conversations/${selectedId}/status`, {
        method: 'POST',
        requireAuthToken: true,
        body: JSON.stringify({ status: nextStatus }),
      }),
    onSuccess: () => {
      void refetchDetail();
      void refetchList();
    },
  });

  const consentMutation = useMutation({
    mutationFn: (nextMarketing: boolean) =>
      apiRequest('/api/whatsapp/consents', {
        method: 'POST',
        requireAuthToken: true,
        body: JSON.stringify({
          customerId: detailData?.customer?.id,
          phoneNumber: detailData!.conversation.phoneNumber,
          utilityOptIn: true,
          marketingOptIn: nextMarketing,
        }),
      }),
    onSuccess: () => {
      void refetchDetail();
      setFeedback({ type: 'ok', text: t('تم تحديث موافقة العميل للتسويق عبر واتساب.', 'Customer consent updated.') });
    },
  });

  const selectedTemplate = useMemo(
    () => (statusData?.templates ?? []).find((tpl) => tpl.key === selectedTemplateKey),
    [statusData?.templates, selectedTemplateKey],
  );

  const activeConv = detailData?.conversation;
  const withinWindow = Boolean(activeConv?.withinServiceWindow);
  const effectiveManualText =
    composerMode === 'template' ? selectedTemplate?.bodyAr || '' : replyText.trim();
  const manualWaUrl = activeConv
    ? buildClickToChatUrl(activeConv.phoneNumber, effectiveManualText || 'مرحباً من غيمة لوندري')
    : '#';

  const handleManualClickToChat = async () => {
    if (!activeConv) return;
    try {
      const res = await apiRequest<{ warningAr: string }>('/api/whatsapp/click-to-chat', {
        method: 'POST',
        requireAuthToken: true,
        body: JSON.stringify({
          phoneNumber: activeConv.phoneNumber,
          messagePreview: effectiveManualText || 'فتح محادثة يدوية عبر wa.me',
          customerId: activeConv.customerId ?? undefined,
          orderId: detailData?.recentOrders[0]?.id,
          conversationId: activeConv.id,
          requestedStatus: 'click_to_chat',
        }),
      });
      setFeedback({ type: 'warn', text: res.warningAr });
      void refetchDetail();
      void refetchList();
    } catch {
      // Allow external wa.me link to proceed
    }
  };

  return (
    <PageTransition className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-950">
            {t('صندوق محادثات WhatsApp الرسمي', 'Official WhatsApp Conversations Inbox')}
          </h1>
          <p className="mt-1 text-xs text-slate-500">
            {t(
              'استقبال والرد على رسائل العملاء، الالتزام بنافذة خدمة العملاء 24 ساعة، وتوثيق الموظف والطلبات.',
              'Two-pane inbox with 24-hour Meta Customer Service Window enforcement and Customer/Order 360.',
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold ${
              statusData?.isConfigured
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-amber-200 bg-amber-50 text-amber-800'
            }`}
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>
              {statusData?.isConfigured ? t('Meta Cloud API مفعّل', 'Cloud API Active') : t('وضع التحضير / Click-to-Chat', 'Cloud API Unconfigured')}
            </span>
          </span>
          <button
            type="button"
            onClick={() => setShowNewForm((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>{t('محادثة جديدة', 'New Chat')}</span>
          </button>
          <Link
            to="/admin/whatsapp"
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:border-blue-600"
          >
            {t('إعدادات الربط والقوالب', 'Connection & Templates')}
          </Link>
        </div>
      </div>

      {showNewForm && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (normalizePhoneDigits(newPhone).length >= 7) openNewConvMutation.mutate();
          }}
          className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 bg-white p-4"
        >
          <input
            dir="ltr"
            required
            value={newPhone}
            onChange={(e) => setNewPhone(e.target.value)}
            placeholder="0770... / 964788..."
            className="w-64 rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs"
          />
          <button
            type="submit"
            disabled={openNewConvMutation.isPending}
            className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
          >
            {t('فتح المحادثة', 'Open Conversation')}
          </button>
        </form>
      )}

      {feedback && (
        <div
          className={`rounded-xl border px-4 py-2.5 text-xs font-medium ${
            feedback.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : feedback.type === 'warn'
                ? 'border-amber-200 bg-amber-50 text-amber-900'
                : 'border-rose-200 bg-rose-50 text-rose-900'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* 3-Column Two-Pane + Customer 360 Workspace */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Left Pane: Conversations List */}
        <div className="lg:col-span-4 rounded-2xl border border-slate-200 bg-white overflow-hidden flex flex-col max-h-[75vh]">
          <div className="border-b border-slate-100 p-3 space-y-2.5">
            <div className="relative">
              <Search className="pointer-events-none absolute start-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
              <input
                value={searchQ}
                onChange={(e) => setSearchQ(e.target.value)}
                placeholder={t('بحث بالاسم أو الهاتف...', 'Search name or phone...')}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 ps-9 pe-3 text-xs focus:border-blue-600 focus:bg-white focus:outline-none"
              />
            </div>
            <div className="flex gap-1 text-[11px] font-semibold">
              {(['all', 'new', 'open', 'closed'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`flex-1 rounded-lg py-1.5 transition-colors ${
                    statusFilter === st ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {st === 'all'
                    ? t('الكل', 'All')
                    : st === 'new'
                      ? t('جديد', 'New')
                      : st === 'open'
                        ? t('مفتوح', 'Open')
                        : t('مغلق', 'Closed')}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
            {loadingList ? (
              <div className="p-6 text-center text-xs text-slate-500">{t('جارٍ التحميل...', 'Loading...')}</div>
            ) : (convListData?.conversations ?? []).length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500 space-y-2">
                <Inbox className="mx-auto h-7 w-7 text-slate-300" />
                <p>{t('لا توجد محادثات مطابقة بعد', 'No conversations yet')}</p>
              </div>
            ) : (
              convListData!.conversations.map((c) => {
                const active = selectedId === c.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setSelectedId(c.id)}
                    className={`w-full text-start p-3.5 transition-colors ${
                      active ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-bold text-xs text-slate-950 truncate">{c.customerFullName}</p>
                        <p dir="ltr" className="text-start font-mono text-[11px] text-slate-500">
                          +{c.phoneNumber}
                        </p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {c.unreadCount > 0 && (
                          <span className="rounded-md bg-emerald-600 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white">
                            {c.unreadCount}
                          </span>
                        )}
                        <span
                          className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${
                            c.withinServiceWindow
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : 'bg-slate-100 text-slate-500'
                          }`}
                        >
                          {c.withinServiceWindow ? '24h' : 'Tpl'}
                        </span>
                      </div>
                    </div>
                    <p className="mt-1.5 text-[11px] text-slate-600 line-clamp-1">
                      {c.lastMessagePreview || t('بدء محادثة جديدة', 'New thread')}
                    </p>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Center Pane: Thread & 24h Window Composer */}
        <div className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white overflow-hidden flex flex-col min-h-[540px] max-h-[75vh]">
          {!activeConv ? (
            <div className="flex flex-1 flex-col items-center justify-center p-8 text-center text-xs text-slate-500">
              <MessageCircle className="h-9 w-9 text-slate-300" />
              <p className="mt-2">{t('اختر محادثة من القائمة لعرض التفاصيل والرد.', 'Select a conversation to view messages.')}</p>
            </div>
          ) : (
            <>
              {/* Thread Header */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
                <div>
                  <h2 className="text-sm font-bold text-slate-950">{activeConv.customerFullName}</h2>
                  <p dir="ltr" className="text-start font-mono text-[11px] text-slate-500">
                    +{activeConv.phoneNumber}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <select
                    value={activeConv.status}
                    onChange={(e) => statusMutation.mutate(e.target.value as 'new' | 'open' | 'closed')}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold"
                  >
                    <option value="new">{t('جديد', 'New')}</option>
                    <option value="open">{t('مفتوح', 'Open')}</option>
                    <option value="closed">{t('مغلق', 'Closed')}</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => void refetchDetail()}
                    className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50"
                    title={t('تحديث', 'Refresh')}
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {/* 24h Customer Service Window Notice */}
              <div
                className={`flex items-center justify-between gap-2 px-4 py-2 text-[11px] font-semibold ${
                  withinWindow
                    ? 'border-b border-emerald-200 bg-emerald-50 text-emerald-900'
                    : 'border-b border-amber-200 bg-amber-50 text-amber-900'
                }`}
              >
                <div className="flex items-center gap-1.5">
                  <Clock className="h-3.5 w-3.5 shrink-0" />
                  <span>
                    {withinWindow
                      ? t(
                          `نافذة 24 ساعة مفتوحة (${activeConv.serviceWindowRemainingMinutes} دقيقة متبقية) — النص الحر متاح`,
                          `24h window open (${activeConv.serviceWindowRemainingMinutes}m left)`,
                        )
                      : t(
                          'نافذة خدمة العملاء 24 ساعة مغلقة — يتطلب قالب معتمد (Approved Template) لإعادة التواصل',
                          '24h Customer Service Window closed — Approved Template required',
                        )}
                  </span>
                </div>
              </div>

              {/* Messages */}
              <div className="flex-1 overflow-y-auto bg-[#efeae2]/45 p-4 space-y-2.5">
                {(detailData?.messages ?? []).map((msg) => {
                  const isInbound = msg.direction === 'inbound';
                  const isNote = msg.isInternalNote;
                  return (
                    <div
                      key={msg.id}
                      className={`flex ${isNote ? 'justify-center' : isInbound ? 'justify-start' : 'justify-end'}`}
                    >
                      <div
                        className={`max-w-[85%] rounded-xl px-3.5 py-2 text-xs shadow-2xs ${
                          isNote
                            ? 'border border-amber-200 bg-amber-50 text-amber-950'
                            : isInbound
                              ? 'border border-slate-200 bg-white text-slate-900'
                              : 'border border-emerald-200 bg-emerald-100 text-slate-950'
                        }`}
                      >
                        {isNote && (
                          <p className="mb-1 flex items-center gap-1 text-[10px] font-bold text-amber-800">
                            <StickyNote className="h-3 w-3" />
                            <span>{t('ملاحظة داخلية', 'Internal Note')} · {msg.staffName || 'Staff'}</span>
                          </p>
                        )}
                        {!isNote && !isInbound && msg.staffName && (
                          <p className="mb-0.5 text-[10px] font-bold text-emerald-900">{msg.staffName}</p>
                        )}
                        {msg.templateName && (
                          <p className="mb-0.5 font-mono text-[10px] text-blue-700">[{msg.templateName}]</p>
                        )}
                        <p className="whitespace-pre-wrap leading-relaxed">{msg.payloadPreview}</p>
                        <div className="mt-1 flex items-center justify-between gap-3 text-[10px] text-slate-500">
                          <span className="font-mono">{msg.status}</span>
                          <span>{formatBaghdadDateTime(msg.createdAt, locale)}</span>
                        </div>
                        {msg.errorMessage && <p className="mt-0.5 text-[10px] text-rose-700">{msg.errorMessage}</p>}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Composer */}
              <div className="border-t border-slate-200 bg-white p-3.5 space-y-2.5">
                <div className="flex gap-1.5 text-[11px] font-semibold">
                  <button
                    type="button"
                    onClick={() => setComposerMode('text')}
                    disabled={!withinWindow}
                    className={`flex-1 rounded-lg py-1.5 border ${
                      composerMode === 'text'
                        ? 'border-emerald-600 bg-emerald-50 text-emerald-800'
                        : 'border-slate-200 text-slate-600 disabled:opacity-45'
                    }`}
                  >
                    {t('نص حر (24س)', 'Free Text')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setComposerMode('template')}
                    className={`flex-1 rounded-lg py-1.5 border ${
                      composerMode === 'template'
                        ? 'border-blue-600 bg-blue-50 text-blue-800'
                        : 'border-slate-200 text-slate-600'
                    }`}
                  >
                    {t('قالب معتمد', 'Template')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setComposerMode('internal_note')}
                    className={`flex-1 rounded-lg py-1.5 border ${
                      composerMode === 'internal_note'
                        ? 'border-amber-500 bg-amber-50 text-amber-900'
                        : 'border-slate-200 text-slate-600'
                    }`}
                  >
                    {t('ملاحظة داخلية', 'Internal Note')}
                  </button>
                </div>

                {composerMode === 'template' ? (
                  <div className="space-y-2">
                    <select
                      value={selectedTemplateKey}
                      onChange={(e) => setSelectedTemplateKey(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                    >
                      {(statusData?.templates ?? []).map((tpl) => (
                        <option key={tpl.key} value={tpl.key}>
                          {tpl.titleAr} ({tpl.metaTemplateName})
                        </option>
                      ))}
                    </select>
                    {selectedTemplate && (
                      <p className="rounded-xl border border-slate-100 bg-slate-50 p-2.5 text-[11px] text-slate-700 leading-relaxed">
                        {selectedTemplate.bodyAr}
                      </p>
                    )}
                  </div>
                ) : (
                  <textarea
                    rows={3}
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    placeholder={
                      composerMode === 'internal_note'
                        ? t('اكتب ملاحظة داخلية لفريق العمل فقط...', 'Internal team note...')
                        : withinWindow
                          ? t('اكتب ردك للعميل...', 'Write reply to customer...')
                          : t('نافذة 24 ساعة مغلقة — اختر القالب المعتمد أعلاه.', '24h window closed — switch to Template mode.')
                    }
                    className="w-full rounded-xl border border-slate-200 p-2.5 text-xs focus:border-blue-600 focus:outline-none"
                  />
                )}

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <a
                    href={manualWaUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => void handleManualClickToChat()}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    <span>{t('فتح يدوي (wa.me)', 'Manual wa.me')}</span>
                  </a>

                  <button
                    type="button"
                    disabled={
                      replyMutation.isPending ||
                      (composerMode === 'text' && (!withinWindow || !replyText.trim())) ||
                      (composerMode === 'internal_note' && !replyText.trim())
                    }
                    onClick={() => replyMutation.mutate()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                  >
                    <Send className="h-3.5 w-3.5" />
                    <span>
                      {composerMode === 'internal_note'
                        ? t('حفظ الملاحظة', 'Save Note')
                        : t('إرسال عبر القناة الرسمية', 'Send Reply')}
                    </span>
                  </button>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Right Pane: Customer & Order 360 Sidebar */}
        <div className="lg:col-span-3 rounded-2xl border border-slate-200 bg-white p-4 space-y-4 max-h-[75vh] overflow-y-auto">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
            <User className="h-4 w-4 text-blue-600" />
            <h3 className="text-xs font-bold text-slate-950">{t('ملف العميل والطلبات 360°', 'Customer & Order 360°')}</h3>
          </div>

          {!activeConv ? (
            <p className="text-xs text-slate-500">{t('اختر محادثة لعرض بيانات العميل.', 'Select a thread to view profile.')}</p>
          ) : (
            <>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs space-y-1">
                <p className="font-bold text-slate-950">
                  {detailData?.customer?.fullName || activeConv.customerFullName}
                </p>
                <p dir="ltr" className="text-start font-mono text-[11px] text-slate-600">
                  +{activeConv.phoneNumber}
                </p>
                {detailData?.customer && (
                  <div className="flex items-center justify-between pt-1 text-[11px]">
                    <span className="font-mono text-blue-700">{detailData.customer.customerCode}</span>
                    <span className="font-bold text-amber-700">
                      {detailData.customer.loyaltyPoints} {t('نقطة ولاء', 'pts')}
                    </span>
                  </div>
                )}
              </div>

              {/* WhatsApp Marketing Consent Toggle */}
              <div className="rounded-xl border border-slate-200 p-3 space-y-2 text-xs">
                <p className="font-bold text-slate-900">{t('موافقة رسائل واتساب', 'WhatsApp Opt-in')}</p>
                <label className="flex items-center justify-between gap-2 text-[11px] text-slate-700">
                  <span>{t('موافقة العروض والتسويق', 'Marketing Consent')}</span>
                  <input
                    type="checkbox"
                    checked={Boolean(detailData?.consent?.marketingOptIn)}
                    disabled={consentMutation.isPending}
                    onChange={(e) => consentMutation.mutate(e.target.checked)}
                  />
                </label>
                <p className="text-[10px] text-slate-500">
                  {t('إشعارات الطلبات الخدمية (Utility) مفعلة لمتابعة الطلب.', 'Order utility updates follow customer booking consent.')}
                </p>
              </div>

              {/* Recent Orders */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs font-bold text-slate-900">
                  <span className="inline-flex items-center gap-1">
                    <FileText className="h-3.5 w-3.5 text-blue-600" />
                    <span>{t('آخر الطلبات', 'Recent Orders')}</span>
                  </span>
                </div>
                {(detailData?.recentOrders ?? []).length === 0 ? (
                  <p className="text-[11px] text-slate-500">{t('لا توجد طلبات مرتبطة بهذا الرقم بعد.', 'No linked orders yet.')}</p>
                ) : (
                  detailData!.recentOrders.map((o) => (
                    <Link
                      key={o.id}
                      to={`/admin/orders?q=${encodeURIComponent(o.orderNumber)}`}
                      className="block rounded-xl border border-slate-200 p-2.5 text-xs hover:border-blue-600 transition-colors"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-mono font-bold text-slate-950">{o.orderNumber}</span>
                        <span className="font-semibold text-blue-700">{o.status}</span>
                      </div>
                      <div className="mt-1 flex items-center justify-between text-[11px] text-slate-500 tabular-nums">
                        <span>{formatIqd(o.totalIqd, locale)}</span>
                        {o.remainingIqd > 0 && (
                          <span className="text-amber-700">
                            {t('متبقي:', 'Due:')} {formatIqd(o.remainingIqd, locale)}
                          </span>
                        )}
                      </div>
                    </Link>
                  ))
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </PageTransition>
  );
};
