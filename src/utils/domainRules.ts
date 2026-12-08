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
  techPartner: 'ABRAZ+',
  websiteUrl: 'https://ghaymalaundary.store',
  supportPhone: '+964 770 000 0000',
  supportEmail: 'care@ghaymalaundary.store',
  addressAr: 'مجمع دار السلام السكني، بغداد، العراق',
  addressEn: 'Dar Al-Salam Residential Complex, Baghdad, Iraq',
  hoursAr: 'يومياً من 08:00 صباحاً حتى 11:00 مساءً',
  hoursEn: 'Daily 08:00 AM — 11:00 PM',
  descriptionAr:
    'نظام غسيل وكوي ذكي وتوثيق بالصور مخصص لسكان مجمع دار السلام السكني في بغداد، بتطوير تقني من ABRAZ+.',
  descriptionEn:
    'Dedicated smart laundry, steam care, and photo-verified doorstep pickup service for Dar Al-Salam Complex residents, engineered by ABRAZ+.',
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
    'media.read',
    'media.manage',
    'notifications.read',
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
    'notifications.read',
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

