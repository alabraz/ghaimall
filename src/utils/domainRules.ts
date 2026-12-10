export type RoleCode =
  | 'SUPER_ADMIN'
  | 'ADMIN'
  | 'MANAGER'
  | 'RECEPTION'
  | 'SALES'
  | 'LAUNDRY_OPS'
  | 'DELIVERY'
  | 'ACCOUNTANT'
  | 'CUSTOMER';

export const ALL_ROLES: RoleCode[] = [
  'SUPER_ADMIN',
  'ADMIN',
  'MANAGER',
  'RECEPTION',
  'SALES',
  'LAUNDRY_OPS',
  'DELIVERY',
  'ACCOUNTANT',
  'CUSTOMER',
];

export const ORDER_STATUSES = [
  'New',
  'Pickup Scheduled',
  'Received',
  'Sorting',
  'In Progress',
  'Quality Inspection',
  'Ready',
  'Out for Delivery',
  'Delivered',
  'Cancelled',
  'Returned',
  'Reprocessing',
] as const;

export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const ORDER_STATUS_LABELS_AR: Record<OrderStatus, string> = {
  New: 'جديد',
  'Pickup Scheduled': 'مجدول للاستلام',
  Received: 'تم الاستلام',
  Sorting: 'قيد الفرز',
  'In Progress': 'قيد المعالجة',
  'Quality Inspection': 'فحص الجودة',
  Ready: 'جاهز للتسليم',
  'Out for Delivery': 'خرج للتوصيل',
  Delivered: 'تم التسليم',
  Cancelled: 'ملغي',
  Returned: 'مرتجع',
  Reprocessing: 'إعادة معالجة',
};

export const ORDER_STATUS_LABELS_EN: Record<OrderStatus, string> = {
  New: 'New',
  'Pickup Scheduled': 'Pickup Scheduled',
  Received: 'Received',
  Sorting: 'Sorting',
  'In Progress': 'In Progress',
  'Quality Inspection': 'Quality Inspection',
  Ready: 'Ready for Delivery',
  'Out for Delivery': 'Out for Delivery',
  Delivered: 'Delivered',
  Cancelled: 'Cancelled',
  Returned: 'Returned',
  Reprocessing: 'Reprocessing',
};

export type DeliveryTaskStatus = 'Pending' | 'Assigned' | 'En Route' | 'Completed' | 'Failed';

export const DELIVERY_TASK_STATUS_LABELS_AR: Record<DeliveryTaskStatus, string> = {
  Pending: 'قيد الانتظار',
  Assigned: 'مُسند لمندوب',
  'En Route': 'المندوب في طريقه إليكم',
  Completed: 'مكتمل / تم التنفيذ',
  Failed: 'تعذر التنفيذ',
};

export const DELIVERY_TASK_STATUS_LABELS_EN: Record<DeliveryTaskStatus, string> = {
  Pending: 'Pending',
  Assigned: 'Assigned',
  'En Route': 'En Route',
  Completed: 'Completed',
  Failed: 'Failed',
};

export type PickupCourierStatus =
  | 'awaiting_dispatch'
  | 'en_route'
  | 'picked_up'
  | 'handed_to_ghayma';

export function getPickupCourierMessage(
  status: string | null | undefined,
  courierName?: string | null,
  locale: 'ar' | 'en' = 'ar',
  serviceMode: string = 'pickup_delivery',
) {
  if (serviceMode === 'direct_dropoff') {
    return locale === 'ar'
      ? 'تسليم مباشر في مقر مغسلة غيمة لوندري'
      : 'Direct drop-off at Ghayma Laundry counter';
  }
  const normalized = (status || 'awaiting_dispatch') as PickupCourierStatus;
  if (normalized === 'en_route') {
    return locale === 'ar'
      ? `المندوب${courierName ? ` (${courierName})` : ''} في طريقه إليكم الآن لاستلام الطلب — يرجى تواجد أحد في الشقة.`
      : `Courier${courierName ? ` (${courierName})` : ''} is en route to your apartment for pickup.`;
  }
  if (normalized === 'picked_up') {
    return locale === 'ar'
      ? `الطلب مستلم من قبل المندوب${courierName ? ` (${courierName})` : ''} وجارٍ نقله إلى مغسلة غيمة.`
      : `Order picked up by courier${courierName ? ` (${courierName})` : ''} and heading to Ghayma Laundry.`;
  }
  if (normalized === 'handed_to_ghayma') {
    return locale === 'ar'
      ? `الطلب مستلم من قبل المندوب${courierName ? ` (${courierName})` : ''} وتم تسليمه إلى مغسلة غيمة بنجاح.`
      : `Picked up by courier${courierName ? ` (${courierName})` : ''} and handed over to Ghayma Laundry.`;
  }
  return locale === 'ar'
    ? 'لم يُستلم من المندوب بعد — جاري إرسال مندوب إلى شقتكم، يرجى تواجد أحد في الشقة، سيصل إليكم قريباً.'
    : 'Not picked up by courier yet — a courier is being dispatched to your apartment soon. Please keep someone available at home.';
}

export interface SiteConfig {
  brandNameAr: string;
  brandNameEn: string;
  techPartner: string;
  websiteUrl: string;
  supportPhone: string;
  supportEmail: string;
  addressAr: string;
  addressEn: string;
  hoursAr: string;
  hoursEn: string;
  descriptionAr: string;
  descriptionEn: string;
  logoUrl: string;
}

export const DEFAULT_SITE_CONFIG: SiteConfig = {
  brandNameAr: 'غيمة لوندري',
  brandNameEn: 'Ghayma Laundry',
  techPartner: 'غيمة لوندري — الإدارة التقنية',
  websiteUrl: 'https://ghaymalaundary.store',
  supportPhone: '+964 788 777 1110',
  supportEmail: 'care@ghaymalaundary.store',
  addressAr: 'مجمع دار السلام السكني، بغداد، العراق',
  addressEn: 'Dar Al-Salam Residential Complex, Baghdad, Iraq',
  hoursAr: 'يومياً من 08:00 صباحاً حتى 11:00 مساءً',
  hoursEn: 'Daily 08:00 AM — 11:00 PM',
  descriptionAr:
    'نظام غسيل وكوي ذكي وتوثيق بالصور مخصص لسكان مجمع دار السلام السكني في بغداد.',
  descriptionEn:
    'Dedicated smart laundry, steam care, and photo-verified doorstep pickup service for Dar Al-Salam Complex residents.',
  logoUrl: '',
};

export const PHOTO_STAGES = [
  'Customer Booking',
  'Before Pickup',
  'Direct Reception',
  'During Processing',
  'Quality Inspection',
  'Before Delivery',
  'Customer Complaint',
] as const;

export type PhotoStage = (typeof PHOTO_STAGES)[number];

export const EXPRESS_24H_SURCHARGE_IQD = 2000;
export const STANDARD_TURNAROUND_HOURS = 48;
export const EXPRESS_TURNAROUND_HOURS = 24;
export const LOYALTY_IQD_PER_POINT = 1000;
export const LOYALTY_POINT_VALUE_IQD = 50;

export const ROLE_PERMISSION_DEFAULTS: Record<RoleCode, string[]> = {
  SUPER_ADMIN: ['*'],
  ADMIN: [
    'users.read',
    'users.create_employee',
    'users.create_customer',
    'users.manage_staff',
    'buildings.read',
    'customers.read',
    'customers.write',
    'services.read',
    'services.write',
    'orders.read',
    'orders.write',
    'orders.transition',
    'photos.read',
    'photos.write',
    'delivery.read',
    'delivery.assign',
    'finance.read',
    'finance.collect',
    'finance.invoice',
    'finance.expense',
    'whatsapp.read',
    'whatsapp.send',
    'whatsapp.manage',
    'whatsapp.templates',
    'pwa.manage',
    'media.read',
    'media.manage',
    'notifications.read',
    'notifications.manage',
    'reports.read',
    'audit.read',
  ],
  MANAGER: [
    'users.read',
    'buildings.read',
    'customers.read',
    'customers.write',
    'services.read',
    'services.write',
    'orders.read',
    'orders.write',
    'orders.transition',
    'photos.read',
    'photos.write',
    'media.read',
    'media.manage',
    'delivery.read',
    'delivery.assign',
    'finance.read',
    'whatsapp.read',
    'whatsapp.send',
    'whatsapp.manage',
    'whatsapp.templates',
    'notifications.read',
    'notifications.manage',
    'reports.read',
  ],
  RECEPTION: [
    'buildings.read',
    'customers.read',
    'customers.write',
    'services.read',
    'orders.read',
    'orders.write',
    'orders.transition',
    'photos.read',
    'photos.write',
    'media.read',
    'delivery.read',
    'finance.collect',
    'finance.invoice',
    'whatsapp.read',
    'whatsapp.send',
    'notifications.read',
  ],
  SALES: [
    'buildings.read',
    'customers.read',
    'customers.write',
    'services.read',
    'orders.read',
    'orders.write',
    'finance.read',
    'finance.invoice',
    'whatsapp.send',
  ],
  LAUNDRY_OPS: [
    'services.read',
    'orders.read',
    'orders.transition_ops',
    'photos.read',
    'photos.write',
    'media.read',
  ],
  DELIVERY: [
    'delivery.read_own',
    'delivery.update_own',
    'orders.read_assigned',
    'photos.read_assigned',
    'photos.write_assigned',
    'finance.collect_cod',
  ],
  ACCOUNTANT: [
    'buildings.read',
    'customers.read',
    'services.read',
    'orders.read',
    'finance.read',
    'finance.collect',
    'finance.invoice',
    'finance.expense',
    'reports.read',
    'whatsapp.read',
  ],
  CUSTOMER: [
    'profile.read_own',
    'orders.read_own',
    'photos.read_own',
    'finance.read_own',
    'loyalty.read_own',
    'notifications.read_own',
  ],
};

export function hasPermission(roles: RoleCode[], permission: string): boolean {
  if (roles.includes('SUPER_ADMIN')) return true;
  for (const role of roles) {
    const perms = ROLE_PERMISSION_DEFAULTS[role] ?? [];
    if (perms.includes('*') || perms.includes(permission)) return true;
  }
  return false;
}

export function canAssignRole(actorRoles: RoleCode[], targetRole: RoleCode): boolean {
  if (actorRoles.includes('SUPER_ADMIN')) return true;
  if (actorRoles.includes('ADMIN')) {
    return targetRole !== 'SUPER_ADMIN' && targetRole !== 'ADMIN';
  }
  if (actorRoles.includes('MANAGER') || actorRoles.includes('RECEPTION') || actorRoles.includes('SALES')) {
    return targetRole === 'CUSTOMER';
  }
  return false;
}

export function canAccessOrder(
  actor: { profileId: string; customerId?: string | null; employeeId?: string | null; roles: RoleCode[] },
  order: { customerId: string; assignedCourierId?: string | null },
): boolean {
  if (
    hasPermission(actor.roles, 'orders.read') ||
    actor.roles.includes('SUPER_ADMIN')
  ) {
    return true;
  }
  if (actor.roles.includes('DELIVERY') && actor.employeeId && order.assignedCourierId === actor.employeeId) {
    return true;
  }
  if (actor.roles.includes('CUSTOMER') && actor.customerId && order.customerId === actor.customerId) {
    return true;
  }
  return false;
}

export function canAccessDeliveryTask(
  actor: { employeeId?: string | null; roles: RoleCode[] },
  task: { courierEmployeeId?: string | null },
): boolean {
  if (hasPermission(actor.roles, 'delivery.read') || actor.roles.includes('SUPER_ADMIN')) {
    return true;
  }
  if (actor.roles.includes('DELIVERY') && actor.employeeId && task.courierEmployeeId === actor.employeeId) {
    return true;
  }
  return false;
}

export function computeOrderTotals(params: {
  items: Array<{ quantity: number; unitPriceIqd: number }>;
  discountIqd?: number;
  deliveryFeeIqd?: number;
  urgencyFeeIqd?: number;
}) {
  const subtotalIqd = params.items.reduce(
    (sum, item) => sum + Math.max(0, Math.round(item.quantity)) * Math.max(0, Math.round(item.unitPriceIqd)),
    0,
  );
  const discountIqd = Math.min(subtotalIqd, Math.max(0, Math.round(params.discountIqd ?? 0)));
  const deliveryFeeIqd = Math.max(0, Math.round(params.deliveryFeeIqd ?? 0));
  const urgencyFeeIqd = Math.max(0, Math.round(params.urgencyFeeIqd ?? 0));
  const totalIqd = Math.max(0, subtotalIqd - discountIqd + deliveryFeeIqd + urgencyFeeIqd);
  return { subtotalIqd, discountIqd, deliveryFeeIqd, urgencyFeeIqd, totalIqd };
}

export function computeTurnaroundSchedule(baseDate: Date | string, isUrgent: boolean) {
  const start = typeof baseDate === 'string' ? new Date(baseDate) : new Date(baseDate.getTime());
  const validStart = Number.isNaN(start.getTime()) ? new Date() : start;
  const turnaroundHours = isUrgent ? EXPRESS_TURNAROUND_HOURS : STANDARD_TURNAROUND_HOURS;
  const urgencyTier: 'express_24h' | 'standard_48h' = isUrgent ? 'express_24h' : 'standard_48h';
  const urgencyFeeIqd = isUrgent ? EXPRESS_24H_SURCHARGE_IQD : 0;
  const expectedReadyAt = new Date(validStart.getTime() + turnaroundHours * 3600 * 1000);
  return { urgencyTier, urgencyFeeIqd, turnaroundHours, expectedReadyAt };
}

export function computePaymentSummary(totalIqd: number, paidPaymentsIqd: number[]) {
  const paidIqd = paidPaymentsIqd.reduce((sum, amt) => sum + Math.max(0, Math.round(amt)), 0);
  const remainingIqd = Math.max(0, totalIqd - paidIqd);
  let paymentStatus: 'Unpaid' | 'Partial' | 'Paid' = 'Unpaid';
  if (paidIqd > 0 && remainingIqd > 0) paymentStatus = 'Partial';
  else if (totalIqd > 0 && remainingIqd === 0) paymentStatus = 'Paid';
  else if (totalIqd === 0 && paidIqd === 0) paymentStatus = 'Unpaid';
  return { paidIqd, remainingIqd, paymentStatus };
}

export function computeFinancialMetrics(params: {
  invoicedSalesIqd: number;
  collectedCashIqd: number;
  operatingExpensesIqd: number;
  personalWithdrawalsIqd: number;
  adSpendIqd?: number;
}) {
  const { invoicedSalesIqd, collectedCashIqd, operatingExpensesIqd, personalWithdrawalsIqd, adSpendIqd = 0 } = params;
  // Personal withdrawals are equity/owner drawings, NEVER operating expenses!
  const netProfitIqd = invoicedSalesIqd - operatingExpensesIqd;
  const profitMarginPct = invoicedSalesIqd > 0 ? Number(((netProfitIqd / invoicedSalesIqd) * 100).toFixed(2)) : 0;
  const accountsReceivableIqd = Math.max(0, invoicedSalesIqd - collectedCashIqd);
  const roas = adSpendIqd > 0 ? Number((invoicedSalesIqd / adSpendIqd).toFixed(2)) : null;
  const roiPct = adSpendIqd > 0 ? Number((((netProfitIqd - adSpendIqd) / adSpendIqd) * 100).toFixed(2)) : null;

  return {
    invoicedSalesIqd,
    collectedCashIqd,
    accountsReceivableIqd,
    operatingExpensesIqd,
    personalWithdrawalsExcludedFromOpExIqd: personalWithdrawalsIqd,
    netProfitIqd,
    profitMarginPct,
    roas,
    roiPct,
  };
}

export function calculateLoyaltyPointsEarned(
  amountPaidIqd: number,
  iqdPerPoint = LOYALTY_IQD_PER_POINT,
): number {
  if (amountPaidIqd <= 0 || iqdPerPoint <= 0) return 0;
  return Math.floor(amountPaidIqd / iqdPerPoint);
}

export function getLoyaltyTierInfo(points: number) {
  const safePts = Math.max(0, Math.floor(points));
  const cashValueIqd = safePts * LOYALTY_POINT_VALUE_IQD;
  if (safePts >= 700) {
    return {
      code: 'platinum' as const,
      labelAr: 'بلاتينيوم VIP',
      labelEn: 'VIP Platinum',
      nextTierPoints: null as number | null,
      remainingToNext: 0,
      progressPct: 100,
      cashValueIqd,
    };
  }
  if (safePts >= 300) {
    return {
      code: 'gold' as const,
      labelAr: 'الفئة الذهبية',
      labelEn: 'Gold Tier',
      nextTierPoints: 700,
      remainingToNext: 700 - safePts,
      progressPct: Math.min(100, Math.round(((safePts - 300) / 400) * 100)),
      cashValueIqd,
    };
  }
  if (safePts >= 100) {
    return {
      code: 'silver' as const,
      labelAr: 'الفئة الفضية',
      labelEn: 'Silver Tier',
      nextTierPoints: 300,
      remainingToNext: 300 - safePts,
      progressPct: Math.min(100, Math.round(((safePts - 100) / 200) * 100)),
      cashValueIqd,
    };
  }
  return {
    code: 'bronze' as const,
    labelAr: 'الفئة الأساسية',
    labelEn: 'Bronze Member',
    nextTierPoints: 100,
    remainingToNext: 100 - safePts,
    progressPct: Math.min(100, Math.round((safePts / 100) * 100)),
    cashValueIqd,
  };
}

export function formatIqd(amount: number, locale: 'ar' | 'en' = 'ar'): string {
  const formatted = new Intl.NumberFormat('en-US').format(Math.round(amount));
  return locale === 'ar' ? `${formatted} د.ع` : `${formatted} IQD`;
}

export function formatBaghdadDateTime(isoOrDate: string | Date, locale: 'ar' | 'en' = 'ar'): string {
  const date = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat(locale === 'ar' ? 'ar-IQ' : 'en-GB', {
    timeZone: 'Asia/Baghdad',
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export interface DoubleEntryLineInput {
  accountCode: string;
  accountNameAr: string;
  debitIqd: number;
  creditIqd: number;
  memo?: string;
}

export function validateDoubleEntryLines(lines: DoubleEntryLineInput[]) {
  if (!lines || lines.length < 2) {
    throw new Error('يجب أن يحتوي القيد المزدوج على طرفين على الأقل (مدين ودائن).');
  }
  let totalDebitIqd = 0;
  let totalCreditIqd = 0;
  for (const line of lines) {
    const dr = Math.max(0, Math.round(line.debitIqd));
    const cr = Math.max(0, Math.round(line.creditIqd));
    if (dr > 0 && cr > 0) {
      throw new Error(`السطر للحساب ${line.accountCode} لا يمكن أن يكون مديناً ودائناً في آنٍ واحد.`);
    }
    if (dr === 0 && cr === 0) {
      throw new Error(`السطر للحساب ${line.accountCode} يجب أن يحتوي على قيمة غير صفرية.`);
    }
    totalDebitIqd += dr;
    totalCreditIqd += cr;
  }
  if (totalDebitIqd <= 0 || totalDebitIqd !== totalCreditIqd) {
    throw new Error(`القيد المزدوج غير متوازن: المدين (${totalDebitIqd}) لا يساوي الدائن (${totalCreditIqd}).`);
  }
  return { totalDebitIqd, totalCreditIqd };
}

export function computeIncomeStatementAndBalance(params: {
  revenueIqd: number;
  cleaningSuppliesUsedOrPurchasedIqd: number;
  operatingExpensesIqd: number;
  personalWithdrawalsIqd: number;
  cashCollectedIqd: number;
  accountsReceivableIqd: number;
  accountsPayableIqd: number;
}) {
  const revenueIqd = Math.max(0, Math.round(params.revenueIqd));
  const cogsSuppliesIqd = Math.max(0, Math.round(params.cleaningSuppliesUsedOrPurchasedIqd));
  const operatingExpensesIqd = Math.max(0, Math.round(params.operatingExpensesIqd));
  const grossProfitIqd = revenueIqd - cogsSuppliesIqd;
  const netProfitLossIqd = grossProfitIqd - operatingExpensesIqd;
  const totalExpensesIqd = cogsSuppliesIqd + operatingExpensesIqd;
  const netCashPositionIqd = Math.max(0, Math.round(params.cashCollectedIqd)) - totalExpensesIqd - Math.max(0, Math.round(params.personalWithdrawalsIqd));
  return {
    revenueIqd,
    cogsSuppliesIqd,
    grossProfitIqd,
    operatingExpensesIqd,
    totalExpensesIqd,
    netProfitLossIqd,
    isProfit: netProfitLossIqd >= 0,
    personalWithdrawalsIqd: Math.max(0, Math.round(params.personalWithdrawalsIqd)),
    accountsReceivableIqd: Math.max(0, Math.round(params.accountsReceivableIqd)),
    accountsPayableIqd: Math.max(0, Math.round(params.accountsPayableIqd)),
    netCashPositionIqd,
  };
}

export function computeDetailedAccountLedger(
  lines: Array<{
    accountCode: string;
    accountNameAr: string;
    debitIqd: number;
    creditIqd: number;
  }>,
) {
  const map = new Map<
    string,
    { accountCode: string; accountNameAr: string; totalDebitIqd: number; totalCreditIqd: number; netBalanceIqd: number }
  >();
  for (const line of lines) {
    const existing = map.get(line.accountCode) ?? {
      accountCode: line.accountCode,
      accountNameAr: line.accountNameAr,
      totalDebitIqd: 0,
      totalCreditIqd: 0,
      netBalanceIqd: 0,
    };
    existing.totalDebitIqd += Math.max(0, Math.round(line.debitIqd));
    existing.totalCreditIqd += Math.max(0, Math.round(line.creditIqd));
    existing.netBalanceIqd = existing.totalDebitIqd - existing.totalCreditIqd;
    map.set(line.accountCode, existing);
  }
  return Array.from(map.values()).sort((a, b) => a.accountCode.localeCompare(b.accountCode));
}

export function buildResidentCredentialsWhatsAppMessage(params: {
  fullName: string;
  email: string;
  password?: string;
  buildingCode: string;
  floorNumber: number;
  apartmentNumber: string;
  websiteUrl?: string;
  brandNameAr?: string;
}) {
  const site = params.websiteUrl || DEFAULT_SITE_CONFIG.websiteUrl;
  const brand = params.brandNameAr || DEFAULT_SITE_CONFIG.brandNameAr;
  const lines = [
    `مرحباً ${params.fullName}،`,
    `تم تفعيل حسابكم الخاص بشقتكم في مجمع دار السلام السكني لدى ${brand}:`,
    `🏢 البناية: ${params.buildingCode} | الطابق: ${params.floorNumber} | الشقة: ${params.apartmentNumber}`,
    `━━━━━━━━━━━━━━━━━━`,
    `📧 البريد الرسمي للدخول: ${params.email}`,
    params.password ? `🔑 كلمة المرور السرية: ${params.password}` : `🔑 كلمة المرور: حسب المسجل مسبقاً لديكم`,
    `🌐 رابط تسجيل الدخول المباشر: ${site}/login`,
    `━━━━━━━━━━━━━━━━━━`,
    `يرجى حفظ البيانات وعدم مشاركتها، مع تمنياتنا لكم بتجربة مميزة.`,
    `غيمة`,
  ];
  return lines.join('\n');
}

// ============================================================================
// MEDIA RETENTION, TRACKING STAGE MAPPING & MESSAGING PURE RULES
// ============================================================================

export const DEFAULT_MEDIA_RETENTION_HOURS = 48;

export function computeMediaDeleteScheduledAt(
  deliveredAt: Date | string,
  retentionHours: number = DEFAULT_MEDIA_RETENTION_HOURS,
): Date {
  const safeHours = Number.isFinite(retentionHours) && retentionHours >= 1 ? Math.round(retentionHours) : DEFAULT_MEDIA_RETENTION_HOURS;
  const base = typeof deliveredAt === 'string' ? new Date(deliveredAt) : new Date(deliveredAt.getTime());
  const validBase = Number.isNaN(base.getTime()) ? new Date() : base;
  return new Date(validBase.getTime() + safeHours * 3600 * 1000);
}

export function shouldTriggerMediaDeletionOnTransition(
  previousStatus: string | null | undefined,
  nextStatus: string,
): 'schedule' | 'cancel' | 'noop' {
  if (nextStatus === 'Delivered') {
    return 'schedule';
  }
  if (previousStatus === 'Delivered' && nextStatus !== 'Delivered') {
    return 'cancel';
  }
  return 'noop';
}

export function isMediaDueForDeletion(params: {
  orderStatus: string;
  deleteScheduledAt: Date | string | null | undefined;
  deletionStatus: string;
  now?: Date;
}): boolean {
  if (params.orderStatus !== 'Delivered') return false;
  if (params.deletionStatus !== 'scheduled' && params.deletionStatus !== 'failed') return false;
  if (!params.deleteScheduledAt) return false;
  const scheduled =
    typeof params.deleteScheduledAt === 'string'
      ? new Date(params.deleteScheduledAt)
      : params.deleteScheduledAt;
  if (Number.isNaN(scheduled.getTime())) return false;
  const current = params.now ?? new Date();
  return current.getTime() >= scheduled.getTime();
}

export type TrackingStageCode = 'RECEIVED' | 'PROCESSING' | 'READY' | 'DELIVERED' | 'CANCELLED';

export function mapOrderStatusToTrackingStage(status: string): TrackingStageCode {
  if (status === 'Delivered') return 'DELIVERED';
  if (status === 'Cancelled' || status === 'Returned') return 'CANCELLED';
  if (status === 'Ready' || status === 'Out for Delivery') return 'READY';
  if (
    status === 'Sorting' ||
    status === 'In Progress' ||
    status === 'Quality Inspection' ||
    status === 'Reprocessing'
  ) {
    return 'PROCESSING';
  }
  return 'RECEIVED';
}

export const TRACKING_STAGE_LABELS_AR: Record<TrackingStageCode, string> = {
  RECEIVED: 'تم الاستلام',
  PROCESSING: 'قيد الغسيل والمعالجة',
  READY: 'جاهز للتسليم',
  DELIVERED: 'تم التسليم',
  CANCELLED: 'ملغي / مرتجع',
};

export const TRACKING_STAGE_LABELS_EN: Record<TrackingStageCode, string> = {
  RECEIVED: 'RECEIVED',
  PROCESSING: 'PROCESSING',
  READY: 'READY',
  DELIVERED: 'DELIVERED',
  CANCELLED: 'CANCELLED',
};

export function normalizePhoneDigits(phone: string): string {
  const digits = phone.replace(/[^\d]/g, '');
  if (digits.startsWith('964')) return digits;
  if (digits.startsWith('07')) return `964${digits.slice(1)}`;
  if (digits.startsWith('7')) return `964${digits}`;
  return digits;
}

export function maskPhoneNumber(phone: string | null | undefined): string {
  if (!phone) return '—';
  const raw = phone.trim();
  const digits = raw.replace(/[^\d]/g, '');
  if (digits.length < 6) return '***';
  const prefix = digits.slice(0, 3);
  const suffix = digits.slice(-2);
  return `+${prefix} *** *** ${suffix}`;
}

export function matchesOrderPhoneVerification(
  customerPhone: string | null | undefined,
  submittedPhoneOrLast4: string | null | undefined,
): boolean {
  if (!customerPhone || !submittedPhoneOrLast4) return false;
  const cleanSubmitted = submittedPhoneOrLast4.replace(/[^\d]/g, '');
  if (cleanSubmitted.length < 4) return false;
  const normCustomer = normalizePhoneDigits(customerPhone);
  if (cleanSubmitted.length === 4) {
    return normCustomer.endsWith(cleanSubmitted);
  }
  return normalizePhoneDigits(submittedPhoneOrLast4) === normCustomer;
}

export function buildReadyWhatsAppText(params: {
  customerName: string;
  orderNumber: string;
  readyAtLabel?: string;
  trackUrl: string;
  customTemplateAr?: string | null;
}): string {
  if (params.customTemplateAr && params.customTemplateAr.trim()) {
    return params.customTemplateAr
      .replaceAll('{{customerName}}', params.customerName || 'عميلنا العزيز')
      .replaceAll('{{orderNumber}}', params.orderNumber)
      .replaceAll('{{deliveryDate}}', params.readyAtLabel || 'اليوم')
      .replaceAll('{{trackUrl}}', params.trackUrl);
  }
  return [
    `مرحباً ${params.customerName}،`,
    `طلبك في غيمة لوندري رقم ${params.orderNumber} أصبح جاهزاً للتسليم 🎉`,
    params.readyAtLabel ? `الموعد المتاح للتسليم: ${params.readyAtLabel}` : '',
    `يمكنك متابعة حالة الطلب والتفاصيل عبر الرابط: ${params.trackUrl}`,
    `غيمة لوندري — مجمع دار السلام`,
  ]
    .filter(Boolean)
    .join('\n');
}

export const BUSINESS_WHATSAPP_LOCAL = '07887771110';
export const BUSINESS_WHATSAPP_INTL = '9647887771110';

export type AvailabilityStatus = 'available' | 'unavailable' | 'paused' | 'restricted';

export interface AvailabilitySnapshot {
  status: AvailabilityStatus | string;
  acceptOrders: boolean;
  isVisible: boolean;
  pauseReasonAr?: string | null;
  customerMessageAr?: string | null;
  pausedFrom?: string | Date | null;
  resumeAt?: string | Date | null;
  maxQtyPerOrder?: number | null;
}

export function evaluateBookability(params: {
  service?: AvailabilitySnapshot | null;
  item?: AvailabilitySnapshot | null;
  requestedQty?: number;
  now?: Date;
}): { bookable: boolean; reasonAr: string | null; status: AvailabilityStatus } {
  const now = params.now ?? new Date();
  const check = (snap: AvailabilitySnapshot | null | undefined) => {
    if (!snap) return null;
    if (!snap.isVisible || snap.status === 'unavailable') {
      return {
        bookable: false,
        reasonAr: snap.customerMessageAr || snap.pauseReasonAr || 'الخدمة غير متاحة حالياً',
        status: 'unavailable' as AvailabilityStatus,
      };
    }
    const pausedUntil = snap.resumeAt ? new Date(snap.resumeAt) : null;
    const isWindowActive = !pausedUntil || Number.isNaN(pausedUntil.getTime()) || now.getTime() < pausedUntil.getTime();
    if ((!snap.acceptOrders || snap.status === 'paused') && isWindowActive) {
      return {
        bookable: false,
        reasonAr: snap.customerMessageAr || snap.pauseReasonAr || 'متوقف مؤقتاً في الوقت الحالي',
        status: 'paused' as AvailabilityStatus,
      };
    }
    if (snap.status === 'restricted' && snap.maxQtyPerOrder && params.requestedQty && params.requestedQty > snap.maxQtyPerOrder) {
      return {
        bookable: false,
        reasonAr: `الحد الأقصى المتاح لهذا البند هو ${snap.maxQtyPerOrder} لكل طلب`,
        status: 'restricted' as AvailabilityStatus,
      };
    }
    if (snap.status === 'restricted') {
      return {
        bookable: true,
        reasonAr: snap.customerMessageAr || snap.pauseReasonAr || null,
        status: 'restricted' as AvailabilityStatus,
      };
    }
    return null;
  };

  const svcResult = check(params.service);
  if (svcResult && !svcResult.bookable) return svcResult;
  const itemResult = check(params.item);
  if (itemResult) return itemResult;
  if (svcResult) return svcResult;
  return { bookable: true, reasonAr: null, status: 'available' };
}

export function getPricingMethodLabel(method: string, locale: 'ar' | 'en' = 'ar'): string {
  const map: Record<string, { ar: string; en: string }> = {
    per_piece: { ar: 'بالقطعة', en: 'Per Piece' },
    per_pair: { ar: 'بالزوج', en: 'Per Pair' },
    per_kg: { ar: 'بالكيلو', en: 'Per Kg' },
    per_sqm: { ar: 'بالمتر المربع', en: 'Per Sq.m' },
    per_linear_m: { ar: 'بالمتر الطولي', en: 'Per Linear Meter' },
    flat: { ar: 'سعر مقطوع', en: 'Flat Rate' },
    inspection: { ar: 'يتطلب معاينة', en: 'Requires Inspection' },
  };
  return map[method]?.[locale] || map.per_piece[locale];
}

export function buildAdminBookingWhatsAppMessage(params: {
  orderNumber: string;
  createdAt: string | Date;
  status: string;
  customerName: string;
  customerPhone: string;
  complexName?: string;
  buildingCode?: string | null;
  floorNumber?: number | null;
  apartmentNumber?: string | null;
  serviceMode: string;
  urgencyTier?: string;
  pickupScheduledAt?: string | Date | null;
  expectedReadyAt?: string | Date | null;
  subtotalIqd: number;
  deliveryFeeIqd?: number;
  urgencyFeeIqd?: number;
  discountIqd?: number;
  totalIqd: number;
  paidIqd?: number;
  remainingIqd?: number;
  paymentMethod: string;
  notes?: string | null;
  items: Array<{
    serviceNameAr?: string | null;
    itemNameAr: string;
    fabricNameAr?: string | null;
    quantity: number;
    unitLabelAr?: string | null;
    pricingMethod?: string | null;
    attributesSummary?: string | null;
    unitPriceIqd: number;
    lineTotalIqd: number;
    notes?: string | null;
  }>;
}): string {
  const stAr = ORDER_STATUS_LABELS_AR[params.status as OrderStatus] || params.status;
  const paymentLabels: Record<string, string> = {
    cash_on_delivery: 'الدفع نقداً عند الاستلام',
    cash_at_store: 'الدفع نقداً في المغسلة',
  };
  const addressText = params.buildingCode
    ? `${params.complexName || 'مجمع دار السلام السكني'} — بناية ${params.buildingCode} — الطابق ${params.floorNumber ?? '—'} — شقة ${params.apartmentNumber ?? '—'}`
    : `${params.complexName || 'مجمع دار السلام السكني'} — تسليم مباشر في المغسلة`;

  const lines: string[] = [
    '🧺 GHAIMA LAUNDRY – طلب حجز جديد',
    '━━━━━━━━━━━━━━━━━━━━',
    `رقم الطلب: ${params.orderNumber}`,
    `تاريخ وتوقيت الحجز: ${formatBaghdadDateTime(params.createdAt, 'ar')}`,
    `حالة الطلب: ${stAr}`,
    '',
    '👤 بيانات العميل:',
    `• الاسم: ${params.customerName}`,
    `• الهاتف: ${params.customerPhone}`,
    `• العنوان: ${addressText}`,
    `• طريقة الاستلام: ${params.serviceMode === 'direct_dropoff' ? 'تسليم مباشر في المغسلة' : 'استلام من باب الشقة'}`,
    `• مستوى السرعة: ${params.urgencyTier === 'express_24h' ? 'مستعجل (24 ساعة)' : 'قياسي (48 ساعة)'}`,
    '',
    '🧾 تفاصيل الخدمات والقطع:',
  ];

  params.items.forEach((item, index) => {
    const isInspection = item.pricingMethod === 'inspection';
    const unitPart = isInspection
      ? 'يتطلب معاينة'
      : `${formatIqd(item.unitPriceIqd, 'ar')} × ${item.quantity}${item.unitLabelAr ? ` (${item.unitLabelAr})` : ''} = ${formatIqd(item.lineTotalIqd, 'ar')}`;
    const metaParts = [
      item.serviceNameAr ? `القسم: ${item.serviceNameAr}` : null,
      item.fabricNameAr ? `القماش/الخامة: ${item.fabricNameAr}` : null,
      item.attributesSummary ? `المواصفات: ${item.attributesSummary}` : null,
      item.notes ? `ملاحظة: ${item.notes}` : null,
    ].filter(Boolean);

    lines.push(`${index + 1}. ${item.itemNameAr} — ${unitPart}`);
    if (metaParts.length > 0) {
      lines.push(`   ↳ ${metaParts.join(' | ')}`);
    }
  });

  lines.push('');
  lines.push('💰 الملخص المالي:');
  lines.push(`• المجموع الفرعي: ${formatIqd(params.subtotalIqd, 'ar')}`);
  if ((params.deliveryFeeIqd ?? 0) > 0) {
    lines.push(`• أجور التوصيل: ${formatIqd(params.deliveryFeeIqd ?? 0, 'ar')}`);
  }
  if ((params.urgencyFeeIqd ?? 0) > 0) {
    lines.push(`• رسوم الاستعجال: ${formatIqd(params.urgencyFeeIqd ?? 0, 'ar')}`);
  }
  if ((params.discountIqd ?? 0) > 0) {
    lines.push(`• الخصم: -${formatIqd(params.discountIqd ?? 0, 'ar')}`);
  }
  lines.push(`• الإجمالي: ${formatIqd(params.totalIqd, 'ar')}`);
  lines.push(`• المدفوع: ${formatIqd(params.paidIqd ?? 0, 'ar')}`);
  lines.push(`• المتبقي: ${formatIqd(params.remainingIqd ?? params.totalIqd, 'ar')}`);
  lines.push(`• طريقة الدفع: ${paymentLabels[params.paymentMethod] || params.paymentMethod}`);

  lines.push('');
  lines.push('📅 المواعيد والملاحظات:');
  if (params.pickupScheduledAt) {
    lines.push(`• موعد الاستلام المقترح: ${formatBaghdadDateTime(params.pickupScheduledAt, 'ar')}`);
  }
  if (params.expectedReadyAt) {
    lines.push(`• موعد الجاهزية المتوقع: ${formatBaghdadDateTime(params.expectedReadyAt, 'ar')}`);
  }
  lines.push(`• ملاحظات العميل: ${params.notes?.trim() ? params.notes.trim() : 'لا توجد ملاحظات إضافية'}`);
  lines.push('━━━━━━━━━━━━━━━━━━━━');
  lines.push('Ghayma Laundry — Dar Al-Salam Complex, Baghdad');
  return lines.join('\n');
}

export function buildWaMeUrl(phoneOrLocal: string, message: string): string {
  const digits = normalizePhoneDigits(phoneOrLocal);
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}

// ============================================================================
// NOTIFICATIONS, REMINDERS, VISUAL ASSETS & DAR AL-SALAM PURE RULES
// ============================================================================

export const NOTIFICATION_TYPES = [
  'ORDER_UPDATE',
  'ORDER_READY',
  'PICKUP',
  'DELIVERY',
  'REMINDER',
  'BILLING',
  'PROMO',
  'ADMIN_NOTICE',
] as const;

export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export const NOTIFICATION_TYPE_LABELS_AR: Record<NotificationType, string> = {
  ORDER_UPDATE: 'تحديث الطلب',
  ORDER_READY: 'اكتمال الطلب',
  PICKUP: 'الاستلام',
  DELIVERY: 'التوصيل',
  REMINDER: 'التذكير',
  BILLING: 'الفواتير',
  PROMO: 'العروض',
  ADMIN_NOTICE: 'إشعار إداري',
};

export const NOTIFICATION_TYPE_LABELS_EN: Record<NotificationType, string> = {
  ORDER_UPDATE: 'Order Update',
  ORDER_READY: 'Order Ready',
  PICKUP: 'Pickup',
  DELIVERY: 'Delivery',
  REMINDER: 'Reminder',
  BILLING: 'Billing',
  PROMO: 'Offers & Promos',
  ADMIN_NOTICE: 'Admin Notice',
};

export const REMINDER_TYPES = [
  'pickup_slot',
  'order_ready',
  'delivery_slot',
  'balance_due',
  'unpaid_invoice',
  'appointment_reminder',
  'unfinished_booking',
  'periodic_care',
] as const;

export type ReminderType = (typeof REMINDER_TYPES)[number];

export const REMINDER_TYPE_LABELS_AR: Record<ReminderType, string> = {
  pickup_slot: 'موعد استلام',
  order_ready: 'طلب جاهز',
  delivery_slot: 'موعد التوصيل',
  balance_due: 'مبلغ متبقٍ',
  unpaid_invoice: 'فاتورة غير مسددة',
  appointment_reminder: 'موعد محدد',
  unfinished_booking: 'طلب غير مكتمل',
  periodic_care: 'تذكير دوري',
};

export const REMINDER_TYPE_LABELS_EN: Record<ReminderType, string> = {
  pickup_slot: 'Pickup Slot',
  order_ready: 'Order Ready',
  delivery_slot: 'Delivery Time',
  balance_due: 'Remaining Balance',
  unpaid_invoice: 'Unpaid Invoice',
  appointment_reminder: 'Scheduled Appointment',
  unfinished_booking: 'Unfinished Order',
  periodic_care: 'Periodic Reminder',
};

export const RECURRENCE_RULES = ['none', 'weekly', 'biweekly', 'monthly'] as const;
export type RecurrenceRule = (typeof RECURRENCE_RULES)[number];

export const NOTIFICATION_STATE_TRANSITIONS: Record<'UNREAD' | 'READ' | 'ARCHIVED', Array<'UNREAD' | 'READ' | 'ARCHIVED'>> = {
  UNREAD: ['READ', 'ARCHIVED'],
  READ: ['ARCHIVED', 'UNREAD'],
  ARCHIVED: ['READ'],
};

export function canTransitionNotificationStatus(
  fromStatus: string | null | undefined,
  toStatus: 'UNREAD' | 'READ' | 'ARCHIVED',
): boolean {
  const from = (fromStatus || 'UNREAD').toUpperCase() as 'UNREAD' | 'READ' | 'ARCHIVED';
  if (from === toStatus) return true;
  return (NOTIFICATION_STATE_TRANSITIONS[from] ?? []).includes(toStatus);
}

export function canAccessCustomerNotification(
  actor: { customerId?: string | null; profileId?: string | null; roles?: RoleCode[] },
  notif: { customerId?: string | null; profileId?: string | null; visitorKey?: string | null },
  visitorKey?: string | null,
): boolean {
  if (actor.roles && hasPermission(actor.roles, 'notifications.manage')) {
    return true;
  }
  if (actor.customerId && notif.customerId && actor.customerId === notif.customerId) {
    return true;
  }
  if (actor.profileId && notif.profileId && actor.profileId === notif.profileId) {
    return true;
  }
  if (visitorKey && notif.visitorKey && visitorKey === notif.visitorKey) {
    return true;
  }
  return false;
}

export function evaluateReminderEligibility(params: {
  reminderType: string;
  orderStatus?: string | null;
  orderPaymentStatus?: string | null;
  orderRemainingIqd?: number | null;
  marketingOptIn?: boolean | null;
}): { eligible: boolean; skipReason: string | null } {
  if (params.orderStatus === 'Cancelled' || params.orderStatus === 'Returned') {
    return {
      eligible: false,
      skipReason: 'تم إلغاء التذكير تلقائياً لأن الطلب المرتبط ملغي أو مرتجع.',
    };
  }

  const isFinancialReminder =
    params.reminderType === 'balance_due' || params.reminderType === 'unpaid_invoice';
  if (
    isFinancialReminder &&
    (params.orderPaymentStatus === 'Paid' ||
      (typeof params.orderRemainingIqd === 'number' && params.orderRemainingIqd <= 0))
  ) {
    return {
      eligible: false,
      skipReason: 'تم تخطي تذكير الفاتورة تلقائياً لأن الطلب مدفوع بالكامل.',
    };
  }

  if (params.reminderType === 'periodic_care' && params.marketingOptIn === false) {
    return {
      eligible: false,
      skipReason: 'تم التخطي بناءً على تفضيلات العميل بعدم استلام التذكيرات الترويجية/الدورية.',
    };
  }

  return { eligible: true, skipReason: null };
}

export function computeNextRecurrenceDate(
  currentRun: Date | string,
  recurrenceRule: string | null | undefined,
  recurrenceUntil?: Date | string | null,
): Date | null {
  if (!recurrenceRule || recurrenceRule === 'none') return null;
  const base = typeof currentRun === 'string' ? new Date(currentRun) : new Date(currentRun.getTime());
  if (Number.isNaN(base.getTime())) return null;

  const next = new Date(base.getTime());
  if (recurrenceRule === 'weekly') {
    next.setUTCDate(next.getUTCDate() + 7);
  } else if (recurrenceRule === 'biweekly') {
    next.setUTCDate(next.getUTCDate() + 14);
  } else if (recurrenceRule === 'monthly') {
    next.setUTCMonth(next.getUTCMonth() + 1);
  } else {
    return null;
  }

  if (recurrenceUntil) {
    const until =
      typeof recurrenceUntil === 'string' ? new Date(recurrenceUntil) : recurrenceUntil;
    if (!Number.isNaN(until.getTime()) && next.getTime() > until.getTime()) {
      return null;
    }
  }

  return next;
}

export interface CatalogMediaAssetLite {
  id: string;
  serviceId: number;
  serviceItemId: number | null;
  fabricId: number | null;
  publicUrl: string;
  titleAr: string;
  titleEn: string;
  altAr?: string | null;
  altEn?: string | null;
  isDefault: boolean;
  isActive: boolean;
}

export function resolveCatalogItemVisual(params: {
  serviceId: number;
  serviceItemId?: number | null;
  fabricId?: number | null;
  assets: CatalogMediaAssetLite[];
  itemImageUrl?: string | null;
  serviceImageUrl?: string | null;
}): {
  imageUrl: string | null;
  source: 'fabric_variant' | 'item_default' | 'service_default' | 'legacy_field' | 'none';
  hasDistinctFabricMatch: boolean;
  matchedAsset: CatalogMediaAssetLite | null;
} {
  const activeAssets = params.assets.filter((a) => a.isActive && Boolean(a.publicUrl));

  // 1. Exact item + fabric visual asset
  if (params.serviceItemId && params.fabricId) {
    const exactMatch =
      activeAssets.find(
        (a) =>
          a.serviceItemId === params.serviceItemId &&
          a.fabricId === params.fabricId &&
          a.isDefault,
      ) ??
      activeAssets.find(
        (a) => a.serviceItemId === params.serviceItemId && a.fabricId === params.fabricId,
      );
    if (exactMatch) {
      return {
        imageUrl: exactMatch.publicUrl,
        source: 'fabric_variant',
        hasDistinctFabricMatch: true,
        matchedAsset: exactMatch,
      };
    }
  }

  // 2. General default asset for the service item (fabricId is null)
  if (params.serviceItemId) {
    const itemDefault =
      activeAssets.find(
        (a) => a.serviceItemId === params.serviceItemId && a.fabricId === null && a.isDefault,
      ) ??
      activeAssets.find(
        (a) => a.serviceItemId === params.serviceItemId && a.fabricId === null,
      );
    if (itemDefault) {
      return {
        imageUrl: itemDefault.publicUrl,
        source: 'item_default',
        hasDistinctFabricMatch: false,
        matchedAsset: itemDefault,
      };
    }
  }

  // 3. Item legacy imageUrl
  if (params.itemImageUrl) {
    return {
      imageUrl: params.itemImageUrl,
      source: 'legacy_field',
      hasDistinctFabricMatch: false,
      matchedAsset: null,
    };
  }

  // 4. Service-level asset in library
  const svcAsset = activeAssets.find(
    (a) => a.serviceId === params.serviceId && a.serviceItemId === null && a.isDefault,
  ) ?? activeAssets.find((a) => a.serviceId === params.serviceId && a.serviceItemId === null);
  if (svcAsset) {
    return {
      imageUrl: svcAsset.publicUrl,
      source: 'service_default',
      hasDistinctFabricMatch: false,
      matchedAsset: svcAsset,
    };
  }

  if (params.serviceImageUrl) {
    return {
      imageUrl: params.serviceImageUrl,
      source: 'legacy_field',
      hasDistinctFabricMatch: false,
      matchedAsset: null,
    };
  }

  return {
    imageUrl: null,
    source: 'none',
    hasDistinctFabricMatch: false,
    matchedAsset: null,
  };
}

export function validateDarAlSalamHierarchy(params: {
  selectedCategoryId?: number | null;
  selectedBuildingId?: number | null;
  selectedFloorNumber?: number | null;
  apartment: {
    id: number;
    buildingId: number;
    floorNumber: number;
  };
  building: {
    id: number;
    categoryId: number;
    totalFloors: number;
  };
}): { valid: boolean; errorAr: string | null } {
  if (params.apartment.buildingId !== params.building.id) {
    return { valid: false, errorAr: 'الشقة المختارة لا تنتمي إلى البناية المحددة.' };
  }
  if (
    params.selectedBuildingId &&
    params.apartment.buildingId !== params.selectedBuildingId
  ) {
    return { valid: false, errorAr: 'عدم تطابق البناية مع الشقة المحددة.' };
  }
  if (
    params.selectedCategoryId &&
    params.building.categoryId !== params.selectedCategoryId
  ) {
    return { valid: false, errorAr: 'البناية المحددة لا تتبع الفئة المختارة.' };
  }
  if (
    params.selectedFloorNumber !== undefined &&
    params.selectedFloorNumber !== null &&
    params.apartment.floorNumber !== params.selectedFloorNumber
  ) {
    return { valid: false, errorAr: 'رقم الطابق المختار لا يطابق طابق الشقة الفعلي.' };
  }
  if (
    params.apartment.floorNumber < 1 ||
    params.apartment.floorNumber > params.building.totalFloors
  ) {
    return { valid: false, errorAr: 'رقم الطابق خارج نطاق الطوابق الحقيقي للبناية.' };
  }
  return { valid: true, errorAr: null };
}

// ============================================================================
// PWA SETTINGS, PLATFORM DETECTION & OFFICIAL META WHATSAPP RULES
// ============================================================================

export interface PwaConfig {
  appName: string;
  shortName: string;
  descriptionAr: string;
  descriptionEn: string;
  iconUrl: string;
  splashImageUrl: string;
  splashBgColor: string;
  themeColor: string;
  backgroundColor: string;
  installBannerTextAr: string;
  installBannerTextEn: string;
  showInstallButton: boolean;
  iosInstructionsAr: string;
  iosInstructionsEn: string;
  enableOfflinePage: boolean;
  enablePushNotifications: boolean;
}

export const DEFAULT_PWA_CONFIG: PwaConfig = {
  appName: 'Ghaima Laundry',
  shortName: 'Ghaima',
  descriptionAr:
    'نظام غيمة لوندري الذكي للعناية بالملابس والمفروشات في مجمع دار السلام السكني ببغداد.',
  descriptionEn:
    'Smart laundry care and photo-verified doorstep pickup for Dar Al-Salam Complex residents.',
  iconUrl: '/pwa-512x512.png',
  splashImageUrl: '/pwa-512x512.png',
  splashBgColor: '#F8FAFC',
  themeColor: '#0057D9',
  backgroundColor: '#F8FAFC',
  installBannerTextAr:
    'ثبّت تطبيق غيمة لوندري على هاتفك للوصول الفوري وتتبع الطلبات بدون متجر.',
  installBannerTextEn:
    'Install Ghayma Laundry on your phone for instant access and live order tracking.',
  showInstallButton: true,
  iosInstructionsAr:
    'اضغط على زر المشاركة (Share) في شريط Safari ثم اختر "إضافة إلى الشاشة الرئيسية".',
  iosInstructionsEn:
    'Tap Share in Safari toolbar, then select "Add to Home Screen".',
  enableOfflinePage: true,
  enablePushNotifications: true,
};

export type PwaPlatformKind =
  | 'standalone'
  | 'ios_safari'
  | 'ios_other'
  | 'android'
  | 'desktop_chromium'
  | 'unsupported';

export function detectPwaPlatform(
  userAgent: string,
  isStandalone: boolean,
): {
  platform: PwaPlatformKind;
  isIOS: boolean;
  isAndroid: boolean;
  isSafari: boolean;
  requiresHomeScreenForPush: boolean;
} {
  const ua = (userAgent || '').toLowerCase();
  const isIOS = /iphone|ipad|ipod/.test(ua);
  const isAndroid = /android/.test(ua);
  const isIOSOtherBrowser = isIOS && /crios|fxios|edgios|opios|duckduckgo|gsa/.test(ua);
  const isSafari = isIOS && /safari/.test(ua) && !isIOSOtherBrowser;

  if (isStandalone) {
    return {
      platform: 'standalone',
      isIOS,
      isAndroid,
      isSafari,
      requiresHomeScreenForPush: false,
    };
  }

  if (isIOS) {
    return {
      platform: isSafari ? 'ios_safari' : 'ios_other',
      isIOS: true,
      isAndroid: false,
      isSafari,
      requiresHomeScreenForPush: true,
    };
  }

  if (isAndroid) {
    return {
      platform: 'android',
      isIOS: false,
      isAndroid: true,
      isSafari: false,
      requiresHomeScreenForPush: false,
    };
  }

  if (/chrome|edg|chromium|opr/.test(ua)) {
    return {
      platform: 'desktop_chromium',
      isIOS: false,
      isAndroid: false,
      isSafari: false,
      requiresHomeScreenForPush: false,
    };
  }

  return {
    platform: 'unsupported',
    isIOS: false,
    isAndroid: false,
    isSafari: false,
    requiresHomeScreenForPush: false,
  };
}

export function canDisconnectWhatsApp(roles: RoleCode[]): boolean {
  return roles.includes('SUPER_ADMIN');
}

export const WHATSAPP_CS_WINDOW_MS = 24 * 60 * 60 * 1000;

export function isWithinWhatsAppServiceWindow(
  lastCustomerMessageAt: Date | string | null | undefined,
  now: Date = new Date(),
): {
  withinWindow: boolean;
  expiresAt: string | null;
  remainingMinutes: number;
} {
  if (!lastCustomerMessageAt) {
    return { withinWindow: false, expiresAt: null, remainingMinutes: 0 };
  }
  const msgDate =
    typeof lastCustomerMessageAt === 'string'
      ? new Date(lastCustomerMessageAt)
      : lastCustomerMessageAt;
  if (Number.isNaN(msgDate.getTime())) {
    return { withinWindow: false, expiresAt: null, remainingMinutes: 0 };
  }
  const expiresMs = msgDate.getTime() + WHATSAPP_CS_WINDOW_MS;
  const remainingMs = expiresMs - now.getTime();
  if (remainingMs <= 0) {
    return {
      withinWindow: false,
      expiresAt: new Date(expiresMs).toISOString(),
      remainingMinutes: 0,
    };
  }
  return {
    withinWindow: true,
    expiresAt: new Date(expiresMs).toISOString(),
    remainingMinutes: Math.max(1, Math.ceil(remainingMs / 60000)),
  };
}

export type CoexistenceMode =
  | 'not_configured'
  | 'coexistence_ready'
  | 'coexistence_blocked'
  | 'cloud_api_standard';

export function evaluateWhatsAppCoexistenceEligibility(input: {
  metaAppIdSet: boolean;
  metaAppSecretSet: boolean;
  metaConfigIdSet: boolean;
  accessTokenSet: boolean;
  phoneNumberIdSet?: boolean;
  businessPhoneIntl: string;
  linkedDevicesCount?: number;
  hasOfficialMetaApproval?: boolean;
  existingBusinessPortfolioVerified?: boolean;
}): {
  eligible: boolean;
  mode: CoexistenceMode;
  blockersAr: string[];
  blockersEn: string[];
  summaryAr: string;
} {
  const blockersAr: string[] = [];
  const blockersEn: string[] = [];

  if (!input.businessPhoneIntl || !input.businessPhoneIntl.startsWith('964')) {
    blockersAr.push('الرقم الرسمي المعتمد في النظام ليس رقم أعمال عراقي بصيغة دولية (+964).');
    blockersEn.push('Configured business phone is not an Iraqi (+964) international number.');
  }

  if (!input.metaAppIdSet || !input.metaAppSecretSet || !input.metaConfigIdSet) {
    blockersAr.push(
      'بيانات Meta Embedded Signup غير مكتملة في الخادم (META_APP_ID / META_APP_SECRET / META_CONFIG_ID).',
    );
    blockersEn.push(
      'Server Meta Embedded Signup environment variables (META_APP_ID / META_APP_SECRET / META_CONFIG_ID) are missing.',
    );
  }

  if (typeof input.linkedDevicesCount === 'number' && input.linkedDevicesCount > 4) {
    blockersAr.push(
      'تجاوز تطبيق WhatsApp Business حد الأجهزة المرتبطة المسموح بها في وضع التعايش (أكثر من 4 أجهزة).',
    );
    blockersEn.push('WhatsApp Business App exceeds max allowed linked devices (> 4) for Coexistence.');
  }

  if (input.existingBusinessPortfolioVerified === false) {
    blockersAr.push('محفظة Meta Business Portfolio تحتاج توثيقاً رسمياً قبل تفعيل التعايش.');
    blockersEn.push('Meta Business Portfolio requires verification before Coexistence.');
  }

  if (input.hasOfficialMetaApproval === false) {
    blockersAr.push('التطبيق لم يُفعّل بعد كـ Tech Provider / Embedded Signup Coexistence لدى Meta للعراق (+964).');
    blockersEn.push('Meta Tech Provider / Embedded Signup Coexistence approval for Iraq (+964) is pending.');
  }

  if (!input.metaAppIdSet || !input.metaAppSecretSet || !input.metaConfigIdSet) {
    if (input.accessTokenSet && input.phoneNumberIdSet) {
      return {
        eligible: false,
        mode: 'cloud_api_standard',
        blockersAr,
        blockersEn,
        summaryAr:
          'Cloud API القياسي مهيأ بمتغيرات الخادم، لكن وضع التعايش (Coexistence) مع تطبيق الهاتف يتطلب تهيئة Meta Embedded Signup وموافقة Meta الرسمية دون ترحيل قسري.',
      };
    }
    return {
      eligible: false,
      mode: 'not_configured',
      blockersAr,
      blockersEn,
      summaryAr:
        'الربط الرسمي عبر Meta Cloud API ووضع التعايش غير مكتمل الإعداد في متغيرات الخادم. يُنصح بالإبقاء على الرقم +9647887771110 دون تغيير لحين إكمال تطبيق Meta.',
    };
  }

  if (blockersAr.length > 0) {
    return {
      eligible: false,
      mode: 'coexistence_blocked',
      blockersAr,
      blockersEn,
      summaryAr:
        'يوجد عائق يمنع تفعيل وضع التعايش (Coexistence) تلقائياً على الرقم +9647887771110. راجع العوائق أدناه ولا تقم بترحيل الرقم كرقم Cloud حصري إلا بعد التأكد.',
    };
  }

  return {
    eligible: true,
    mode: 'coexistence_ready',
    blockersAr: [],
    blockersEn: [],
    summaryAr:
      'المتطلبات الأساسية لـ Meta Embedded Signup ووضع التعايش متوفرة على الخادم؛ تحقق داخل نافذة Meta Embedded Signup من ظهور خيار ربط تطبيق WhatsApp Business على رقم +9647887771110 قبل التأكيد.',
  };
}

export function sanitizeClickToChatAttemptLabel(
  requestedStatus: string | null | undefined,
): 'click_to_chat' | 'pending_manual' {
  if (requestedStatus === 'pending_manual') return 'pending_manual';
  return 'click_to_chat';
}




