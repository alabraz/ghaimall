import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canAccessCustomerNotification,
  canTransitionNotificationStatus,
  computeNextRecurrenceDate,
  evaluateReminderEligibility,
  resolveCatalogItemVisual,
  validateDarAlSalamHierarchy,
  type CatalogMediaAssetLite,
} from '../src/utils/domainRules.ts';

test('Notification status transition rules enforce valid lifecycle states', () => {
  assert.equal(canTransitionNotificationStatus('UNREAD', 'READ'), true);
  assert.equal(canTransitionNotificationStatus('UNREAD', 'ARCHIVED'), true);
  assert.equal(canTransitionNotificationStatus('READ', 'ARCHIVED'), true);
  assert.equal(canTransitionNotificationStatus('READ', 'UNREAD'), true);
  assert.equal(canTransitionNotificationStatus('ARCHIVED', 'READ'), true);
  assert.equal(canTransitionNotificationStatus('ARCHIVED', 'UNREAD'), false);
  assert.equal(canTransitionNotificationStatus('UNREAD', 'UNREAD'), true);
});

test('Customer notification IDOR isolation blocks cross-customer and cross-visitor access', () => {
  const notifCustomerA = {
    customerId: 'cust-A',
    profileId: 'prof-A',
    visitorKey: 'visitor-A',
  };

  assert.equal(
    canAccessCustomerNotification(
      { customerId: 'cust-A', profileId: 'prof-A', roles: ['CUSTOMER'] },
      notifCustomerA,
    ),
    true,
  );

  // Customer B cannot read Customer A notification even if passing wrong visitorKey
  assert.equal(
    canAccessCustomerNotification(
      { customerId: 'cust-B', profileId: 'prof-B', roles: ['CUSTOMER'] },
      notifCustomerA,
      'visitor-B',
    ),
    false,
  );

  // Anonymous visitor can access own visitorKey notification
  assert.equal(
    canAccessCustomerNotification({}, { visitorKey: 'visitor-X' }, 'visitor-X'),
    true,
  );

  // Anonymous visitor cannot read Customer A notification with different visitorKey
  assert.equal(
    canAccessCustomerNotification({}, notifCustomerA, 'visitor-Y'),
    false,
  );

  // Admin/manager with notifications.manage permission can inspect
  assert.equal(
    canAccessCustomerNotification(
      { profileId: 'admin-1', roles: ['ADMIN'] },
      notifCustomerA,
    ),
    true,
  );
});

test('Reminder eligibility auto-cancels on Cancelled/Returned orders, skips Paid invoices, and respects marketing opt-out', () => {
  const cancelledOrder = evaluateReminderEligibility({
    reminderType: 'pickup_slot',
    orderStatus: 'Cancelled',
  });
  assert.equal(cancelledOrder.eligible, false);
  assert.ok(cancelledOrder.skipReason);

  const returnedOrder = evaluateReminderEligibility({
    reminderType: 'order_ready',
    orderStatus: 'Returned',
  });
  assert.equal(returnedOrder.eligible, false);

  const paidInvoiceReminder = evaluateReminderEligibility({
    reminderType: 'unpaid_invoice',
    orderStatus: 'Delivered',
    orderPaymentStatus: 'Paid',
    orderRemainingIqd: 0,
  });
  assert.equal(paidInvoiceReminder.eligible, false);

  const zeroBalanceReminder = evaluateReminderEligibility({
    reminderType: 'balance_due',
    orderStatus: 'Ready',
    orderPaymentStatus: 'Partial',
    orderRemainingIqd: 0,
  });
  assert.equal(zeroBalanceReminder.eligible, false);

  const dueBalanceReminder = evaluateReminderEligibility({
    reminderType: 'balance_due',
    orderStatus: 'Ready',
    orderPaymentStatus: 'Partial',
    orderRemainingIqd: 12000,
  });
  assert.equal(dueBalanceReminder.eligible, true);

  const marketingOptOut = evaluateReminderEligibility({
    reminderType: 'periodic_care',
    marketingOptIn: false,
  });
  assert.equal(marketingOptOut.eligible, false);

  const marketingOptIn = evaluateReminderEligibility({
    reminderType: 'periodic_care',
    marketingOptIn: true,
  });
  assert.equal(marketingOptIn.eligible, true);
});

test('computeNextRecurrenceDate schedules weekly, biweekly, monthly and respects recurrenceUntil cutoff', () => {
  const start = new Date('2026-12-01T10:00:00Z');

  const weekly = computeNextRecurrenceDate(start, 'weekly');
  assert.equal(weekly?.toISOString(), '2026-12-08T10:00:00.000Z');

  const biweekly = computeNextRecurrenceDate(start, 'biweekly');
  assert.equal(biweekly?.toISOString(), '2026-12-15T10:00:00.000Z');

  const monthly = computeNextRecurrenceDate(start, 'monthly');
  assert.equal(monthly?.toISOString(), '2027-01-01T10:00:00.000Z');

  assert.equal(computeNextRecurrenceDate(start, 'none'), null);

  // Cutoff before next occurrence returns null
  const expired = computeNextRecurrenceDate(start, 'weekly', new Date('2026-12-05T00:00:00Z'));
  assert.equal(expired, null);
});

test('resolveCatalogItemVisual prioritizes exact (serviceItemId, fabricId) and falls back cleanly to item default', () => {
  const assets: CatalogMediaAssetLite[] = [
    {
      id: 'asset-item-default',
      serviceId: 1,
      serviceItemId: 10,
      fabricId: null,
      publicUrl: '/assets/catalog-photos/cotton_shirt_clean.jpg',
      titleAr: 'قميص قياسي',
      titleEn: 'Default Shirt',
      isDefault: true,
      isActive: true,
    },
    {
      id: 'asset-item-silk',
      serviceId: 1,
      serviceItemId: 10,
      fabricId: 2,
      publicUrl: '/assets/catalog-photos/silk_evening_dress.jpg',
      titleAr: 'قميص حرير',
      titleEn: 'Silk Shirt',
      isDefault: true,
      isActive: true,
    },
    {
      id: 'asset-service-default',
      serviceId: 1,
      serviceItemId: null,
      fabricId: null,
      publicUrl: '/assets/catalog-photos/denim_trousers_fold.jpg',
      titleAr: 'صورة القسم',
      titleEn: 'Service Default',
      isDefault: true,
      isActive: true,
    },
  ];

  // Exact item + fabric match
  const silkMatch = resolveCatalogItemVisual({
    serviceId: 1,
    serviceItemId: 10,
    fabricId: 2,
    assets,
  });
  assert.equal(silkMatch.source, 'fabric_variant');
  assert.equal(silkMatch.hasDistinctFabricMatch, true);
  assert.equal(silkMatch.imageUrl, '/assets/catalog-photos/silk_evening_dress.jpg');

  // Unmapped fabric falls back to item default without claiming distinct fabric match
  const woolFallback = resolveCatalogItemVisual({
    serviceId: 1,
    serviceItemId: 10,
    fabricId: 99,
    assets,
  });
  assert.equal(woolFallback.source, 'item_default');
  assert.equal(woolFallback.hasDistinctFabricMatch, false);
  assert.equal(woolFallback.imageUrl, '/assets/catalog-photos/cotton_shirt_clean.jpg');

  // Item with no item-level assets falls back to service default
  const serviceFallback = resolveCatalogItemVisual({
    serviceId: 1,
    serviceItemId: 55,
    fabricId: 2,
    assets,
  });
  assert.equal(serviceFallback.source, 'service_default');
  assert.equal(serviceFallback.imageUrl, '/assets/catalog-photos/denim_trousers_fold.jpg');
});

test('validateDarAlSalamHierarchy prevents cross-building, cross-category, and out-of-bounds floor selection', () => {
  const building = { id: 12, categoryId: 3, totalFloors: 10 };
  const validApt = { id: 101, buildingId: 12, floorNumber: 6 };

  assert.equal(
    validateDarAlSalamHierarchy({
      selectedCategoryId: 3,
      selectedBuildingId: 12,
      selectedFloorNumber: 6,
      apartment: validApt,
      building,
    }).valid,
    true,
  );

  // Wrong category
  assert.equal(
    validateDarAlSalamHierarchy({
      selectedCategoryId: 2,
      selectedBuildingId: 12,
      selectedFloorNumber: 6,
      apartment: validApt,
      building,
    }).valid,
    false,
  );

  // Wrong building
  assert.equal(
    validateDarAlSalamHierarchy({
      selectedCategoryId: 3,
      selectedBuildingId: 99,
      selectedFloorNumber: 6,
      apartment: validApt,
      building,
    }).valid,
    false,
  );

  // Wrong floor
  assert.equal(
    validateDarAlSalamHierarchy({
      selectedCategoryId: 3,
      selectedBuildingId: 12,
      selectedFloorNumber: 4,
      apartment: validApt,
      building,
    }).valid,
    false,
  );

  // Out-of-bounds floor > totalFloors
  assert.equal(
    validateDarAlSalamHierarchy({
      apartment: { id: 102, buildingId: 12, floorNumber: 15 },
      building,
    }).valid,
    false,
  );
});
