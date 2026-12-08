import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { buildWhatsAppDispatchUrl } from '../src/lib/whatsappSession.ts';

test('buildWhatsAppDispatchUrl uses web.whatsapp.com/send when QR linked and wa.me otherwise', () => {
  const linkedUrl = buildWhatsAppDispatchUrl({
    phoneNumber: '07701234567',
    message: 'مرحباً طلبكم جاهز',
    qrLinked: true,
  });
  assert.ok(linkedUrl.startsWith('https://web.whatsapp.com/send?phone=9647701234567&text='));
  assert.ok(linkedUrl.includes(encodeURIComponent('مرحباً طلبكم جاهز')));

  const unlinkedUrl = buildWhatsAppDispatchUrl({
    phoneNumber: '+964 780 111 2233',
    message: 'تأكيد الحجز',
    qrLinked: false,
  });
  assert.ok(unlinkedUrl.startsWith('https://wa.me/9647801112233?text='));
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
