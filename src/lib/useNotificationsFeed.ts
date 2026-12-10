import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from './authContext.tsx';
import { useSiteSettings } from './siteSettingsContext.tsx';
import { isSupabaseClientConfigured, supabase } from './supabase.ts';

export interface FeedNotificationItem {
  id: string;
  orderId?: string | null;
  eventKey?: string | null;
  notificationType?: string | null;
  priority?: string | null;
  titleAr: string;
  titleEn: string;
  bodyAr: string;
  bodyEn: string;
  channel: string;
  deliveryStatus: string;
  isRead: boolean;
  readAt?: string | null;
  isArchived?: boolean;
  actionUrl?: string | null;
  createdAt: string;
}

interface NotificationsFeedResponse {
  notifications: FeedNotificationItem[];
  unreadCount: number;
}

export function useNotificationsFeed(includeArchived = false) {
  const { actor, getIdToken } = useAuth();
  const { visitorKey } = useSiteSettings();
  const qc = useQueryClient();
  const [freshToast, setFreshToast] = useState<FeedNotificationItem | null>(null);
  const seenIdsRef = useRef<Set<string> | null>(null);

  const queryKey = ['public-notifications', actor?.profileId ?? null, visitorKey, includeArchived];

  const query = useQuery<NotificationsFeedResponse>({
    queryKey,
    queryFn: async () => {
      const token = await getIdToken();
      const params = new URLSearchParams({
        visitorKey,
        ...(includeArchived ? { includeArchived: 'true' } : {}),
      });
      const res = await fetch(`/api/public/notifications?${params.toString()}`, {
        credentials: 'include',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) {
        return { notifications: [], unreadCount: 0 };
      }
      return (await res.json()) as NotificationsFeedResponse;
    },
    refetchInterval: 10_000,
    refetchOnWindowFocus: true,
  });

  // Track genuinely newly arrived unread alerts for non-intrusive live toast
  useEffect(() => {
    const items = query.data?.notifications;
    if (!items) return;
    if (!seenIdsRef.current) {
      seenIdsRef.current = new Set(items.map((n) => n.id));
      return;
    }
    const newlyArrived = items.find((n) => !n.isRead && !seenIdsRef.current!.has(n.id));
    for (const item of items) {
      seenIdsRef.current.add(item.id);
    }
    if (newlyArrived) {
      setFreshToast(newlyArrived);
    }
  }, [query.data?.notifications]);

  // Refetch immediately when tab becomes visible
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void qc.invalidateQueries({ queryKey: ['public-notifications'] });
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [qc]);

  // Subscribe to Supabase Realtime if configured on client
  useEffect(() => {
    const client = supabase;
    if (!isSupabaseClientConfigured || !client) return;
    const channel = client
      .channel(`ghaima-notifs-${actor?.profileId ?? visitorKey}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'customer_notifications' },
        () => {
          void qc.invalidateQueries({ queryKey: ['public-notifications'] });
          void qc.invalidateQueries({ queryKey: ['portal-me'] });
        },
      )
      .subscribe();

    return () => {
      void client.removeChannel(channel);
    };
  }, [actor?.profileId, visitorKey, qc]);

  const markReadMutation = useMutation({
    mutationFn: async (notificationId: string) => {
      const token = await getIdToken();
      await fetch(`/api/public/notifications/${encodeURIComponent(notificationId)}/read`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'ghayma-spa',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ visitorKey }),
      });
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['public-notifications'] });
      void qc.invalidateQueries({ queryKey: ['portal-me'] });
    },
  });

  const markAllReadMutation = useMutation({
    mutationFn: async () => {
      const token = await getIdToken();
      await fetch('/api/public/notifications/read-all', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'ghayma-spa',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ visitorKey }),
      });
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['public-notifications'] });
      void qc.invalidateQueries({ queryKey: ['portal-me'] });
    },
  });

  const archiveMutation = useMutation({
    mutationFn: async (notificationId: string) => {
      const token = await getIdToken();
      await fetch(`/api/public/notifications/${encodeURIComponent(notificationId)}/archive`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'ghayma-spa',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ visitorKey }),
      });
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['public-notifications'] });
      void qc.invalidateQueries({ queryKey: ['portal-me'] });
    },
  });

  return {
    notifications: query.data?.notifications ?? [],
    unreadCount: query.data?.unreadCount ?? 0,
    isLoading: query.isLoading,
    freshToast,
    dismissToast: () => setFreshToast(null),
    markRead: (id: string) => markReadMutation.mutateAsync(id),
    markAllRead: () => markAllReadMutation.mutateAsync(),
    archiveNotification: (id: string) => archiveMutation.mutateAsync(id),
  };
}
