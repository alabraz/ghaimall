import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  buildResidentCredentialsWhatsAppMessage,
  calculateLoyaltyPointsEarned,
  canAccessDeliveryTask,
  canAccessOrder,
  canAssignRole,
  computeDetailedAccountLedger,
  computeFinancialMetrics,
  computeIncomeStatementAndBalance,
  computeOrderTotals,
  computePaymentSummary,
  computeTurnaroundSchedule,
  DELIVERY_TASK_STATUS_LABELS_AR,
  DELIVERY_TASK_STATUS_LABELS_EN,
  EXPRESS_24H_SURCHARGE_IQD,
  getLoyaltyTierInfo,
  getPickupCourierMessage,
  hasPermission,
  PHOTO_STAGES,
  validateDoubleEntryLines,
} from '../src/utils/domainRules.ts';
import { buildFullOrderWhatsAppMessage } from '../src/utils/receiptExport.ts';
import { verifyMetaWebhookSignature } from '../server/utils/webhookSignature.ts';

test('RBAC blocks privilege escalation and enforces strict IDOR scoping', () => {
  // ADMIN cannot assign SUPER_ADMIN or ADMIN
  assert.equal(canAssignRole(['ADMIN'], 'SUPER_ADMIN'), false);
  assert.equal(canAssignRole(['ADMIN'], 'ADMIN'), false);
  assert.equal(canAssignRole(['ADMIN'], 'MANAGER'), true);
  assert.equal(canAssignRole(['SUPER_ADMIN'], 'SUPER_ADMIN'), true);
  assert.equal(canAssignRole(['CUSTOMER'], 'RECEPTION'), false);

  // Delivery cannot read other couriers' orders or delivery tasks
  const courierA = { profileId: 'p1', employeeId: 'emp-a', roles: ['DELIVERY' as const] };
  assert.equal(canAccessOrder(courierA, { customerId: 'c1', assignedCourierId: 'emp-a' }), true);
  assert.equal(canAccessOrder(courierA, { customerId: 'c1', assignedCourierId: 'emp-b' }), false);
  assert.equal(canAccessDeliveryTask(courierA, { courierEmployeeId: 'emp-a' }), true);
  assert.equal(canAccessDeliveryTask(courierA, { courierEmployeeId: 'emp-b' }), false);

  // Customer A cannot access Customer B's order
  const customerA = { profileId: 'p2', customerId: 'cust-a', roles: ['CUSTOMER' as const] };
  assert.equal(canAccessOrder(customerA, { customerId: 'cust-a' }), true);
  assert.equal(canAccessOrder(customerA, { customerId: 'cust-b' }), false);

  // Accountant has finance.read, not users.manage_staff
  assert.equal(hasPermission(['ACCOUNTANT'], 'finance.read'), true);
  assert.equal(hasPermission(['ACCOUNTANT'], 'users.manage_staff'), false);
});

test('Financial calculations compute IQD totals including express 24h fee, partial payments, and exclude personal withdrawals from OpEx', () => {
  const orderTotals = computeOrderTotals({
    items: [
      { quantity: 2, unitPriceIqd: 5000 },
      { quantity: 1, unitPriceIqd: 12000 },
    ],
    discountIqd: 2000,
    deliveryFeeIqd: 3000,
    urgencyFeeIqd: EXPRESS_24H_SURCHARGE_IQD,
  });
  assert.equal(orderTotals.subtotalIqd, 22000);
  assert.equal(orderTotals.urgencyFeeIqd, 2000);
  assert.equal(orderTotals.totalIqd, 25000);

  const unpaid = computePaymentSummary(25000, []);
  assert.equal(unpaid.paymentStatus, 'Unpaid');
  assert.equal(unpaid.remainingIqd, 25000);

  const partial = computePaymentSummary(25000, [10000]);
  assert.equal(partial.paymentStatus, 'Partial');
  assert.equal(partial.paidIqd, 10000);
  assert.equal(partial.remainingIqd, 15000);

  const paid = computePaymentSummary(25000, [10000, 15000]);
  assert.equal(paid.paymentStatus, 'Paid');
  assert.equal(paid.remainingIqd, 0);

  // Personal withdrawals must NEVER reduce Net Profit as an Operating Expense
  const fin = computeFinancialMetrics({
    invoicedSalesIqd: 1_000_000,
    collectedCashIqd: 750_000,
    operatingExpensesIqd: 200_000,
    personalWithdrawalsIqd: 300_000,
    adSpendIqd: 100_000,
  });
  assert.equal(fin.accountsReceivableIqd, 250_000);
  assert.equal(fin.netProfitIqd, 800_000);
  assert.equal(fin.personalWithdrawalsExcludedFromOpExIqd, 300_000);
  assert.equal(fin.profitMarginPct, 80);
  assert.equal(fin.roas, 10);
  assert.equal(fin.roiPct, 700);

  assert.equal(calculateLoyaltyPointsEarned(23500, 1000), 23);
});

test('Turnaround schedule defaults to 48h free and supports 24h express with +2000 IQD surcharge', () => {
  const base = new Date('2026-12-07T10:00:00.000Z');
  const standard = computeTurnaroundSchedule(base, false);
  assert.equal(standard.urgencyTier, 'standard_48h');
  assert.equal(standard.turnaroundHours, 48);
  assert.equal(standard.urgencyFeeIqd, 0);
  assert.equal(standard.expectedReadyAt.getTime() - base.getTime(), 48 * 3600 * 1000);

  const express = computeTurnaroundSchedule(base, true);
  assert.equal(express.urgencyTier, 'express_24h');
  assert.equal(express.turnaroundHours, 24);
  assert.equal(express.urgencyFeeIqd, 2000);
  assert.equal(express.expectedReadyAt.getTime() - base.getTime(), 24 * 3600 * 1000);
});

test('Photo stages include Customer Booking and loyalty tiers calculate accurate IQD discount value', () => {
  assert.equal(PHOTO_STAGES.includes('Customer Booking'), true);

  const bronze = getLoyaltyTierInfo(50);
  assert.equal(bronze.code, 'bronze');
  assert.equal(bronze.cashValueIqd, 2500);
  assert.equal(bronze.remainingToNext, 50);

  const silver = getLoyaltyTierInfo(150);
  assert.equal(silver.code, 'silver');
  assert.equal(silver.cashValueIqd, 7500);
  assert.equal(silver.remainingToNext, 150);

  const gold = getLoyaltyTierInfo(350);
  assert.equal(gold.code, 'gold');
  assert.equal(gold.cashValueIqd, 17500);
  assert.equal(gold.remainingToNext, 350);

  const platinum = getLoyaltyTierInfo(800);
  assert.equal(platinum.code, 'platinum');
  assert.equal(platinum.cashValueIqd, 40000);
  assert.equal(platinum.nextTierPoints, null);
});

test('WhatsApp auto-composer includes customer details, apartment address, full order items, SLA, and ends with غيمة', () => {
  const msg = buildFullOrderWhatsAppMessage({
    order: {
      orderNumber: 'GHM-202612-001',
      invoiceNumber: 'INV-202612-001',
      status: 'Ready',
      urgencyTier: 'express_24h',
      urgencyFeeIqd: 2000,
      expectedReadyAt: '2026-12-08T12:00:00.000Z',
      subtotalIqd: 10000,
      deliveryFeeIqd: 0,
      discountIqd: 0,
      totalIqd: 12000,
      createdAt: '2026-12-07T12:00:00.000Z',
    },
    customer: { fullName: 'محمد علي حسين', primaryPhone: '+9647701234567' },
    apartment: { buildingCode: 'B12', floorNumber: 4, apartmentNumber: '402' },
    items: [
      { itemNameAr: 'دشداشة', quantity: 2, unitPriceIqd: 5000, lineTotalIqd: 10000 },
    ],
  });

  assert.match(msg, /محمد علي حسين/);
  assert.match(msg, /\+9647701234567/);
  assert.match(msg, /B12/);
  assert.match(msg, /الطابق 4/);
  assert.match(msg, /شقة 402/);
  assert.match(msg, /دشداشة × 2/);
  assert.match(msg, /2,000 د\.ع/);
  assert.match(msg, /12,000 د\.ع/);
  assert.equal(msg.trimEnd().endsWith('غيمة'), true);
});

test('Meta WhatsApp HMAC-SHA256 webhook verification validates authentic signatures and rejects tampering', () => {
  const secret = 'test_meta_app_secret_123';
  const payload = JSON.stringify({ object: 'whatsapp_business_account', entry: [] });
  const digest = crypto.createHmac('sha256', secret).update(payload).digest('hex');

  assert.equal(verifyMetaWebhookSignature(payload, `sha256=${digest}`, secret), true);
  assert.equal(verifyMetaWebhookSignature(payload + 'tamper', `sha256=${digest}`, secret), false);
  assert.equal(verifyMetaWebhookSignature(payload, 'sha256=deadbeef', secret), false);
  assert.equal(verifyMetaWebhookSignature(payload, `sha256=${digest}`, undefined), false);
});

test('Double-entry journal validation rejects unbalanced or invalid lines and passes balanced vouchers', () => {
  assert.throws(() =>
    validateDoubleEntryLines([
      { accountCode: '1010', accountNameAr: 'الصندوق', debitIqd: 10000, creditIqd: 0 },
    ]),
  );

  assert.throws(() =>
    validateDoubleEntryLines([
      { accountCode: '1010', accountNameAr: 'الصندوق', debitIqd: 10000, creditIqd: 0 },
      { accountCode: '4010', accountNameAr: 'الإيرادات', debitIqd: 0, creditIqd: 8000 },
    ]),
  );

  assert.throws(() =>
    validateDoubleEntryLines([
      { accountCode: '1010', accountNameAr: 'الصندوق', debitIqd: 5000, creditIqd: 5000 },
      { accountCode: '4010', accountNameAr: 'الإيرادات', debitIqd: 0, creditIqd: 0 },
    ]),
  );

  const balanced = validateDoubleEntryLines([
    { accountCode: '1010', accountNameAr: 'الصندوق النقدي', debitIqd: 25000, creditIqd: 0 },
    { accountCode: '1100', accountNameAr: 'الذمم المدينة', debitIqd: 0, creditIqd: 25000 },
  ]);
  assert.equal(balanced.totalDebitIqd, 25000);
  assert.equal(balanced.totalCreditIqd, 25000);
});

test('Income statement (P&L) and detailed account ledger calculate accurate profit/loss and balances', () => {
  const pnl = computeIncomeStatementAndBalance({
    revenueIqd: 500000,
    cleaningSuppliesUsedOrPurchasedIqd: 80000,
    operatingExpensesIqd: 120000,
    personalWithdrawalsIqd: 50000,
    cashCollectedIqd: 450000,
    accountsReceivableIqd: 50000,
    accountsPayableIqd: 25000,
  });

  assert.equal(pnl.grossProfitIqd, 420000);
  assert.equal(pnl.netProfitLossIqd, 300000);
  assert.equal(pnl.isProfit, true);
  assert.equal(pnl.totalExpensesIqd, 200000);
  assert.equal(pnl.netCashPositionIqd, 200000);

  const ledger = computeDetailedAccountLedger([
    { accountCode: '1010', accountNameAr: 'الصندوق', debitIqd: 100000, creditIqd: 0 },
    { accountCode: '1010', accountNameAr: 'الصندوق', debitIqd: 0, creditIqd: 25000 },
    { accountCode: '4010', accountNameAr: 'إيرادات', debitIqd: 0, creditIqd: 100000 },
  ]);

  assert.equal(ledger.length, 2);
  assert.equal(ledger[0].accountCode, '1010');
  assert.equal(ledger[0].netBalanceIqd, 75000);
  assert.equal(ledger[1].accountCode, '4010');
  assert.equal(ledger[1].netBalanceIqd, -100000);
});

test('Delivery translations, live courier pickup messages, and resident WhatsApp credentials work properly', () => {
  assert.equal(DELIVERY_TASK_STATUS_LABELS_AR['En Route'], 'المندوب في طريقه إليكم');
  assert.equal(DELIVERY_TASK_STATUS_LABELS_EN['En Route'], 'En Route');

  const awaiting = getPickupCourierMessage('awaiting_dispatch', null, 'ar', 'pickup_delivery');
  assert.match(awaiting, /لم يُستلم من المندوب بعد/);
  assert.match(awaiting, /يرجى تواجد أحد في الشقة/);

  const enRoute = getPickupCourierMessage('en_route', 'أحمد', 'ar', 'pickup_delivery');
  assert.match(enRoute, /في طريقه إليكم/);
  assert.match(enRoute, /أحمد/);

  const picked = getPickupCourierMessage('picked_up', 'أحمد', 'ar', 'pickup_delivery');
  assert.match(picked, /مستلم من قبل المندوب/);

  const handed = getPickupCourierMessage('handed_to_ghayma', 'أحمد', 'ar', 'pickup_delivery');
  assert.match(handed, /تسليمه إلى مغسلة غيمة/);

  const waCreds = buildResidentCredentialsWhatsAppMessage({
    fullName: 'محمد جاسم',
    email: 'muhamad@ghaima.com',
    password: 'Secret123',
    buildingCode: 'AA1',
    floorNumber: 3,
    apartmentNumber: '302',
  });
  assert.match(waCreds, /muhamad@ghaima\.com/);
  assert.match(waCreds, /Secret123/);
  assert.match(waCreds, /https:\/\/ghaymalaundary\.store\/login/);
  assert.match(waCreds, /غيمة$/);
});

