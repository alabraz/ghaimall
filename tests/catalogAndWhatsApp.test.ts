import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { buildClickToChatUrl } from '../src/lib/whatsappSession.ts';
import {
  buildAdminBookingWhatsAppMessage,
  buildWaMeUrl,
  BUSINESS_WHATSAPP_INTL,
  BUSINESS_WHATSAPP_LOCAL,
  evaluateBookability,
  getPricingMethodLabel,
} from '../src/utils/domainRules.ts';

test('buildClickToChatUrl formats Iraqi local and international numbers to official wa.me links', () => {
  const localUrl = buildClickToChatUrl('07701234567', 'مرحباً طلبكم جاهز');
  assert.ok(localUrl.startsWith('https://wa.me/9647701234567?text='));
  assert.ok(localUrl.includes(encodeURIComponent('مرحباً طلبكم جاهز')));

  const intlUrl = buildClickToChatUrl('+964 780 111 2233', 'تأكيد الحجز');
  assert.ok(intlUrl.startsWith('https://wa.me/9647801112233?text='));
});

test('seed catalog defines all 6 required garment/textile services and excludes carpet services', () => {
  const seedSource = fs.readFileSync(path.resolve(process.cwd(), 'src/db/seed.ts'), 'utf8');
  const expectedNames = [
    'الغسل والكوي',
    'الكوي فقط',
    'التنظيف الجاف',
    'غسل الملابس الداخلية',
    'تنظيف وغسل الأحذية والتعقيم بالأشعة',
    'غسل المفروشات',
  ];
  for (const name of expectedNames) {
    assert.ok(seedSource.includes(name), `Expected service name in seed: ${name}`);
  }
  assert.ok(seedSource.includes('لا يوجد غسل للسجاد'));
});

test('evaluateBookability enforces service/item pauses, unavailable, resumeAt, and maxQtyPerOrder limits', () => {
  const paused = evaluateBookability({
    service: {
      status: 'paused',
      acceptOrders: false,
      isVisible: true,
      customerMessageAr: 'صيانة البخار حتى الغد',
      resumeAt: '2099-01-01T00:00:00Z',
    },
  });
  assert.equal(paused.bookable, false);
  assert.equal(paused.status, 'paused');
  assert.match(paused.reasonAr ?? '', /صيانة البخار/);

  const expiredPause = evaluateBookability({
    service: {
      status: 'paused',
      acceptOrders: false,
      isVisible: true,
      resumeAt: '2020-01-01T00:00:00Z',
    },
    now: new Date('2026-12-01T00:00:00Z'),
  });
  assert.equal(expiredPause.bookable, true);

  const tooMany = evaluateBookability({
    item: {
      status: 'restricted',
      acceptOrders: true,
      isVisible: true,
      maxQtyPerOrder: 2,
    },
    requestedQty: 3,
  });
  assert.equal(tooMany.bookable, false);
  assert.equal(tooMany.status, 'restricted');

  const withinLimit = evaluateBookability({
    item: {
      status: 'restricted',
      acceptOrders: true,
      isVisible: true,
      maxQtyPerOrder: 2,
    },
    requestedQty: 2,
  });
  assert.equal(withinLimit.bookable, true);
});

test('getPricingMethodLabel & dual WhatsApp 07887771110 booking formatter work cleanly', () => {
  assert.equal(getPricingMethodLabel('inspection', 'ar'), 'يتطلب معاينة');
  assert.equal(getPricingMethodLabel('per_pair', 'ar'), 'بالزوج');
  assert.equal(getPricingMethodLabel('per_linear_m', 'ar'), 'بالمتر الطولي');
  assert.equal(BUSINESS_WHATSAPP_LOCAL, '07887771110');
  assert.equal(BUSINESS_WHATSAPP_INTL, '9647887771110');

  const adminMsg = buildAdminBookingWhatsAppMessage({
    orderNumber: 'GHM-261001',
    createdAt: '2026-12-08T10:00:00Z',
    status: 'New',
    customerName: 'علي حسين',
    customerPhone: '07701112233',
    buildingCode: 'A1',
    floorNumber: 2,
    apartmentNumber: '204',
    serviceMode: 'pickup_delivery',
    urgencyTier: 'standard_48h',
    subtotalIqd: 15000,
    totalIqd: 15000,
    paymentMethod: 'cash_on_delivery',
    items: [
      {
        serviceNameAr: 'التنظيف الجاف',
        itemNameAr: 'فستان سهرة',
        fabricNameAr: 'حرير طبيعي',
        quantity: 1,
        unitLabelAr: 'قطعة',
        pricingMethod: 'inspection',
        unitPriceIqd: 0,
        lineTotalIqd: 0,
      },
    ],
  });

  assert.match(adminMsg, /GHM-261001/);
  assert.match(adminMsg, /حرير طبيعي/);
  assert.match(adminMsg, /يتطلب معاينة/);
  assert.match(adminMsg, /الدفع نقداً عند الاستلام/);

  const waUrl = buildWaMeUrl(BUSINESS_WHATSAPP_LOCAL, adminMsg);
  assert.ok(waUrl.startsWith(`https://wa.me/${BUSINESS_WHATSAPP_INTL}?text=`));
});
