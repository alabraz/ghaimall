import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Building2, Camera, CheckCircle2, MapPin, Navigation, PackageCheck, Truck, UserPlus } from 'lucide-react';
import { CameraCaptureModal } from '../../components/CameraCaptureModal.tsx';
import { PageTransition } from '../../components/MotionPrimitives.tsx';
import { apiRequest } from '../../lib/apiClient.ts';
import { useAuth } from '../../lib/authContext.tsx';
import { useI18n } from '../../lib/i18n.tsx';
import {
  DELIVERY_TASK_STATUS_LABELS_AR,
  DELIVERY_TASK_STATUS_LABELS_EN,
  formatIqd,
  getPickupCourierMessage,
  hasPermission,
  type DeliveryTaskStatus,
} from '../../utils/domainRules.ts';

interface DeliveryPayload {
  tasks: Array<{
    task: {
      id: string;
      orderId: string;
      taskType: 'pickup' | 'delivery';
      status: DeliveryTaskStatus;
      courierEmployeeId: string | null;
      courierNotes: string | null;
      scheduledAt: string | null;
    };
    orderNumber: string;
    orderStatus: string;
    pickupCourierStatus?: string | null;
    pickupConfirmedByName?: string | null;
    serviceMode?: string;
    urgencyTier?: string;
    totalIqd: number;
    remainingIqd: number;
    customerLat?: number | null;
    customerLng?: number | null;
    locationVerified?: boolean;
    customerName: string;
    customerPhone: string;
    buildingCode: string | null;
    floorNumber: number | null;
    apartmentNumber: string | null;
  }>;
  couriers: Array<{
    employeeId: string;
    fullName: string;
    phone: string | null;
    jobTitle: string;
  }>;
}

const ALL_TASK_STATUSES: DeliveryTaskStatus[] = ['Pending', 'Assigned', 'En Route', 'Completed', 'Failed'];

export const AdminDeliveryPage: React.FC = () => {
  const { actor } = useAuth();
  const { t, locale } = useI18n();
  const qc = useQueryClient();
  const canAssign = hasPermission(actor?.roles ?? [], 'delivery.assign');
  const canCreateStaff = hasPermission(actor?.roles ?? [], 'users.create_employee');
  const [notesDraft, setNotesDraft] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState<string | null>(null);
  const [cameraTarget, setCameraTarget] = useState<{ orderId: string; taskType: 'pickup' | 'delivery' } | null>(null);

  const { data, isLoading } = useQuery<DeliveryPayload>({
    queryKey: ['admin-delivery'],
    queryFn: () => apiRequest<DeliveryPayload>('/api/admin/delivery', { requireAuthToken: true }),
  });

  const assignMutation = useMutation({
    mutationFn: ({ taskId, courierEmployeeId }: { taskId: string; courierEmployeeId: string }) =>
      apiRequest(`/api/admin/delivery/${taskId}/assign`, {
        method: 'POST',
        requireAuthToken: true,
        body: JSON.stringify({ courierEmployeeId }),
      }),
    onSuccess: () => {
      setFeedback(t('تم إسناد المهمة إلى المندوب بنجاح', 'Task assigned to courier'));
      void qc.invalidateQueries({ queryKey: ['admin-delivery'] });
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ taskId, status, courierNotes }: { taskId: string; status: string; courierNotes?: string }) =>
      apiRequest(`/api/admin/delivery/${taskId}`, {
        method: 'PATCH',
        requireAuthToken: true,
        body: JSON.stringify({ status, courierNotes }),
      }),
    onSuccess: () => {
      setFeedback(t('تم تحديث حالة المهمة وإشعار العميل وتحديث الوصل تلقائياً', 'Task updated and customer notified'));
      void qc.invalidateQueries({ queryKey: ['admin-delivery'] });
      void qc.invalidateQueries({ queryKey: ['admin-orders'] });
    },
    onError: (err: unknown) => {
      setFeedback(err instanceof Error ? err.message : t('تعذر تحديث حالة المهمة', 'Update failed'));
    },
  });

  const handoverGhaymaMutation = useMutation({
    mutationFn: (taskId: string) =>
      apiRequest(`/api/admin/delivery/${taskId}/handover-ghayma`, {
        method: 'POST',
        requireAuthToken: true,
      }),
    onSuccess: () => {
      setFeedback(t('تم تأكيد تسليم الطلب إلى مغسلة غيمة وإشعار العميل تلقائياً', 'Order handed over to Ghayma and customer notified'));
      void qc.invalidateQueries({ queryKey: ['admin-delivery'] });
      void qc.invalidateQueries({ queryKey: ['admin-orders'] });
    },
    onError: (err: unknown) => {
      setFeedback(err instanceof Error ? err.message : t('تعذر تسجيل التسليم للمغسلة', 'Handover failed'));
    },
  });

  const uploadTaskPhotoMutation = useMutation({
    mutationFn: (payload: {
      orderId: string;
      stage: 'Before Pickup' | 'Before Delivery';
      mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
      base64Data: string;
    }) =>
      apiRequest(`/api/admin/orders/${payload.orderId}/photos`, {
        method: 'POST',
        requireAuthToken: true,
        body: JSON.stringify({
          stage: payload.stage,
          mimeType: payload.mimeType,
          base64Data: payload.base64Data,
          isCustomerVisible: true,
          damageNotes: payload.stage === 'Before Pickup' ? 'توثيق المندوب عند الاستلام' : 'توثيق المندوب عند التسليم',
        }),
      }),
    onSuccess: () => {
      setFeedback(t('تم التقاط وحفظ صورة الملابس في ملف الطلب', 'Garment photo captured and saved to order'));
      void qc.invalidateQueries({ queryKey: ['admin-delivery'] });
    },
    onError: (err: unknown) => {
      setFeedback(err instanceof Error ? err.message : t('فشل رفع الصورة', 'Photo upload failed'));
    },
  });

  return (
    <PageTransition className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-950">
            {t('مهام الاستلام والتوصيل داخل دار السلام', 'Dar Al-Salam Pickup & Delivery')}
          </h1>
          <p className="mt-1 text-xs text-slate-500">
            {t(
              'جدولة مهام المندوبين مع تحديث فوري لحالة الوصل (في طريقه إليكم، تم الاستلام، تم التسليم إلى غيمة لوندري) وإشعار العميل.',
              'Courier dispatch with live digital receipt sync, GPS pins, and garment camera verification.',
            )}
          </p>
        </div>

        {canCreateStaff && (
          <Link
            to="/admin/users"
            className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs font-semibold text-blue-800 hover:bg-blue-100"
          >
            <UserPlus className="h-4 w-4" />
            <span>{t('إدارة وإضافة حسابات المندوبين والموظفين', 'Manage Staff & Courier Accounts')}</span>
          </Link>
        )}
      </div>

      {feedback && (
        <div className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-xs font-medium text-blue-900">
          {feedback}
        </div>
      )}

      {isLoading ? (
        <div className="h-40 animate-pulse rounded-2xl border border-slate-200 bg-white" />
      ) : (data?.tasks ?? []).length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
          {t('لا توجد مهام توصيل أو استلام مسجلة حالياً.', 'No pickup or delivery tasks queued.')}
        </div>
      ) : (
        <div className="space-y-4">
          {data?.tasks.map((row) => {
            const statusLabel =
              locale === 'ar'
                ? DELIVERY_TASK_STATUS_LABELS_AR[row.task.status] ?? row.task.status
                : DELIVERY_TASK_STATUS_LABELS_EN[row.task.status] ?? row.task.status;
            const courierMsg = getPickupCourierMessage(
              row.pickupCourierStatus,
              row.pickupConfirmedByName,
              locale,
              row.serviceMode,
            );

            return (
              <div key={row.task.id} className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
                <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-start">
                  <div className="flex items-start gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-700">
                      <Truck className="h-5 w-5" />
                    </div>
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-mono font-bold text-slate-950">{row.orderNumber}</span>
                        <span>·</span>
                        <span className="rounded-md bg-blue-50 px-2 py-0.5 font-semibold text-blue-700">
                          {row.task.taskType === 'pickup' ? t('مهمة استلام', 'Pickup') : t('مهمة توصيل', 'Delivery')}
                        </span>
                        <span>·</span>
                        <span className="rounded-md bg-slate-100 px-2 py-0.5 font-semibold text-slate-800">
                          {statusLabel}
                        </span>
                      </div>
                      <p className="text-sm font-bold text-slate-900">
                        {row.customerName} (<span dir="ltr" className="font-mono">{row.customerPhone}</span>)
                      </p>
                      <p className="text-xs text-slate-500 tabular-nums">
                        {row.buildingCode
                          ? t(
                              `بناية ${row.buildingCode} · الطابق ${row.floorNumber ?? '—'} · شقة ${row.apartmentNumber ?? '—'}`,
                              `Bldg ${row.buildingCode} · Fl ${row.floorNumber ?? '—'} · Apt ${row.apartmentNumber ?? '—'}`,
                            )
                          : t('تسليم بالفرع', 'Branch Pickup')}
                        {' · '}
                        {t('المتبقي للتحصيل:', 'COD Due:')} <strong className="text-amber-700">{formatIqd(row.remainingIqd, locale)}</strong>
                      </p>

                      <p className="text-[11px] font-medium text-blue-800 bg-blue-50/70 rounded-lg px-2.5 py-1 inline-block">
                        {courierMsg}
                      </p>

                      {row.locationVerified && row.customerLat != null && row.customerLng != null && (
                        <div className="pt-1">
                          <a
                            href={`https://maps.google.com/?q=${row.customerLat},${row.customerLng}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100"
                          >
                            <MapPin className="h-3.5 w-3.5" />
                            <span>{t('فتح موقع العميل الدقيق على الخريطة', 'Open Verified GPS Location')}</span>
                          </a>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {canAssign && (
                      <select
                        value={row.task.courierEmployeeId || ''}
                        onChange={(e) => {
                          if (e.target.value) {
                            assignMutation.mutate({ taskId: row.task.id, courierEmployeeId: e.target.value });
                          }
                        }}
                        className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                      >
                        <option value="">{t('إسناد إلى مندوب...', 'Assign courier...')}</option>
                        {data.couriers.map((c) => (
                          <option key={c.employeeId} value={c.employeeId}>
                            {c.fullName}
                          </option>
                        ))}
                      </select>
                    )}

                    <input
                      value={notesDraft[row.task.id] ?? row.task.courierNotes ?? ''}
                      onChange={(e) => setNotesDraft((p) => ({ ...p, [row.task.id]: e.target.value }))}
                      placeholder={t('ملاحظة المندوب...', 'Courier note...')}
                      className="rounded-xl border border-slate-200 px-3 py-2 text-xs"
                    />

                    <select
                      value={row.task.status}
                      onChange={(e) =>
                        updateMutation.mutate({
                          taskId: row.task.id,
                          status: e.target.value,
                          courierNotes: notesDraft[row.task.id],
                        })
                      }
                      className="rounded-xl border border-slate-200 bg-slate-900 px-3 py-2 text-xs font-semibold text-white"
                    >
                      {ALL_TASK_STATUSES.map((st) => (
                        <option key={st} value={st}>
                          {locale === 'ar' ? DELIVERY_TASK_STATUS_LABELS_AR[st] : DELIVERY_TASK_STATUS_LABELS_EN[st]}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Courier Quick Actions Bar */}
                <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
                  <button
                    type="button"
                    disabled={updateMutation.isPending}
                    onClick={() =>
                      updateMutation.mutate({
                        taskId: row.task.id,
                        status: 'En Route',
                        courierNotes: notesDraft[row.task.id],
                      })
                    }
                    className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-800 hover:bg-blue-100"
                  >
                    <Navigation className="h-3.5 w-3.5" />
                    <span>{t('في طريقي للعميل', 'On My Way to Customer')}</span>
                  </button>

                  <button
                    type="button"
                    disabled={updateMutation.isPending}
                    onClick={() =>
                      updateMutation.mutate({
                        taskId: row.task.id,
                        status: 'Completed',
                        courierNotes: notesDraft[row.task.id],
                      })
                    }
                    className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>
                      {row.task.taskType === 'pickup'
                        ? t('تم استلام الطلب من العميل (تحديث الوصل)', 'Picked Up (Sync Receipt)')
                        : t('تم التسليم للعميل', 'Delivered to Customer')}
                    </span>
                  </button>

                  {row.task.taskType === 'pickup' && (
                    <button
                      type="button"
                      disabled={handoverGhaymaMutation.isPending}
                      onClick={() => handoverGhaymaMutation.mutate(row.task.id)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
                    >
                      <Building2 className="h-3.5 w-3.5" />
                      <span>{t('تسليم إلى غيمة لوندري وإشعار العميل', 'Handover to Ghayma & Notify')}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setCameraTarget({ orderId: row.task.orderId, taskType: row.task.taskType })}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-blue-600"
                  >
                    <Camera className="h-3.5 w-3.5 text-blue-600" />
                    <span>{t('التقاط صورة للملابس', 'Take Garment Photo')}</span>
                  </button>

                  {row.pickupCourierStatus === 'handed_to_ghayma' && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 ms-auto">
                      <PackageCheck className="h-3.5 w-3.5" />
                      {t('مُسلّم لمغسلة غيمة', 'Handed to Ghayma')}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <CameraCaptureModal
        open={Boolean(cameraTarget)}
        onClose={() => setCameraTarget(null)}
        onCapture={(photo) => {
          if (!cameraTarget) return;
          uploadTaskPhotoMutation.mutate({
            orderId: cameraTarget.orderId,
            stage: cameraTarget.taskType === 'pickup' ? 'Before Pickup' : 'Before Delivery',
            mimeType: photo.mimeType,
            base64Data: photo.base64Data,
          });
        }}
      />
    </PageTransition>
  );
};
