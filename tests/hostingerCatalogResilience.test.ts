import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { isNetworkFallbackError } from '../src/db/ensureSchema.ts';
import {
  isValidPublicCatalogPayload,
  mapSupabaseCatalogRows,
} from '../src/lib/publicCatalog.ts';

test('isNetworkFallbackError detects unreachable/timeout IPv6 direct DB errors without swallowing schema errors', () => {
  assert.equal(isNetworkFallbackError({ code: 'ENETUNREACH', message: 'connect ENETUNREACH' }), true);
  assert.equal(isNetworkFallbackError({ code: 'ETIMEDOUT', message: 'connect ETIMEDOUT' }), true);
  assert.equal(isNetworkFallbackError({ code: 'ECONNREFUSED', message: 'connect ECONNREFUSED' }), true);
  assert.equal(isNetworkFallbackError({ message: 'Connection terminated due to connection timeout' }), true);
  assert.equal(isNetworkFallbackError({ code: '42P01', message: 'relation "public.profiles" does not exist' }), false);
  assert.equal(isNetworkFallbackError({ code: '28P01', message: 'password authentication failed' }), false);
});

test('isValidPublicCatalogPayload rejects HTML fallback responses and malformed payloads', () => {
  assert.equal(isValidPublicCatalogPayload('<!doctype html><html><body>SPA</body></html>'), false);
  assert.equal(isValidPublicCatalogPayload(null), false);
  assert.equal(isValidPublicCatalogPayload([]), false);
  assert.equal(isValidPublicCatalogPayload({ services: [] }), false);
  assert.equal(isValidPublicCatalogPayload({ services: [], items: [] }), true);
});

test('mapSupabaseCatalogRows maps snake_case Supabase catalog rows and applies visibility filters', () => {
  const mapped = mapSupabaseCatalogRows({
    services: [
      {
        id: 1,
        code: 'WASH_FOLD',
        name_ar: 'الغسل والكوي',
        name_en: 'Wash & Iron',
        description_ar: 'وصف عربي',
        description_en: 'English desc',
        image_url: '/assets/images/svc_wash_iron_1796867916410.jpg',
        pricing_method: 'per_piece',
        base_price_iqd: 2500,
        estimated_hours: 24,
        terms_ar: 'شروط',
        sort_order: 1,
      },
      {
        id: 2,
        code: 'HIDDEN_SVC',
        name_ar: 'خدمة مخفية',
        name_en: 'Hidden Service',
        description_ar: 'مخفية',
        description_en: 'Hidden',
        image_url: null,
        pricing_method: 'per_piece',
        base_price_iqd: 1000,
        estimated_hours: 12,
        terms_ar: null,
        sort_order: 2,
      },
    ],
    items: [
      {
        id: 10,
        service_id: 1,
        name_ar: 'قميص / بلوزة',
        name_en: 'Shirt / Blouse',
        description_ar: 'كوي بالبخار',
        description_en: 'Steam press',
        unit_label_ar: 'قطعة',
        pricing_method: 'per_piece',
        requires_fabric: true,
        requires_dimensions: false,
        requires_weight: false,
        image_url: '/assets/catalog/shirt.svg',
        price_iqd: 2500,
        sort_order: 1,
      },
      {
        id: 11,
        service_id: 2,
        name_ar: 'بند مخفي',
        name_en: 'Hidden Item',
        description_ar: null,
        description_en: null,
        unit_label_ar: 'قطعة',
        pricing_method: 'per_piece',
        requires_fabric: false,
        requires_dimensions: false,
        requires_weight: false,
        image_url: null,
        price_iqd: 1000,
        sort_order: 1,
      },
    ],
    fabrics: [
      {
        id: 100,
        code: 'COTTON',
        name_ar: 'قطن طبيعي',
        name_en: 'Natural Cotton',
        category: 'natural',
        care_notes_ar: 'غسيل متوازن',
      },
    ],
    itemFabrics: [
      {
        service_item_id: 10,
        fabric_id: 100,
        is_required: false,
        price_delta_iqd: 0,
        is_active: true,
      },
    ],
    availability: [
      {
        entity_type: 'service',
        entity_id: 2,
        status: 'unavailable',
        accept_orders: false,
        is_visible: false,
        pause_reason_ar: 'موقوفة',
        customer_message_ar: null,
        max_qty_per_order: null,
      },
    ],
  });

  assert.equal(mapped.source, 'supabase_direct');
  assert.equal(mapped.services.length, 1);
  assert.equal(mapped.services[0].nameAr, 'الغسل والكوي');
  assert.equal(mapped.services[0].basePriceIqd, 2500);
  assert.equal(mapped.items.length, 1);
  assert.equal(mapped.items[0].serviceId, 1);
  assert.equal(mapped.items[0].priceIqd, 2500);
  assert.equal(mapped.itemFabrics?.length, 1);
  assert.equal(mapped.fabrics?.[0].nameAr, 'قطن طبيعي');
});

test('seed_catalog.sql seeds all 6 core services without carpets and is idempotent', () => {
  const sql = fs.readFileSync(path.resolve(process.cwd(), 'supabase', 'seed_catalog.sql'), 'utf8');
  for (const code of [
    'WASH_FOLD',
    'STEAM_PRESS',
    'DRY_CLEAN',
    'UNDERWEAR_CARE',
    'SHOES_UV_SANITIZE',
    'BEDDING_CARE',
  ]) {
    assert.ok(sql.includes(`'${code}'`), `seed_catalog.sql missing service ${code}`);
  }
  assert.ok(sql.includes('ON CONFLICT (code) DO NOTHING'));
  assert.ok(sql.includes('ON CONFLICT (entity_type, entity_id) DO NOTHING'));
  assert.ok(sql.includes('ON CONFLICT (service_item_id, fabric_id) DO NOTHING'));
  assert.ok(!sql.includes("'CARPET_CARE'"), 'seed_catalog.sql must not seed CARPET_CARE');
});

test('runFullSeed executes seedCatalogAndFinance before seedDarAlSalamComplex', () => {
  const seedTs = fs.readFileSync(path.resolve(process.cwd(), 'src', 'db', 'seed.ts'), 'utf8');
  const fnIndex = seedTs.indexOf('export async function runFullSeed()');
  assert.ok(fnIndex !== -1);
  const body = seedTs.slice(fnIndex);
  const catalogPos = body.indexOf('await seedCatalogAndFinance()');
  const complexPos = body.indexOf('await seedDarAlSalamComplex()');
  assert.ok(catalogPos !== -1 && complexPos !== -1);
  assert.ok(catalogPos < complexPos, 'seedCatalogAndFinance must run before seedDarAlSalamComplex');
});
