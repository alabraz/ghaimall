# دليل نشر غيمة لوندري (GHAIMA LAUNDRY) على Hostinger Node.js + Supabase

هذا الدليل يوضح خطوات ربط البيئة الإنتاجية للنظام عبر **Supabase (PostgreSQL + Auth + Storage)** و**Meta WhatsApp Business Cloud API** على استضافة **Hostinger Node.js**.

---

## 1. إعداد مشروع Supabase

1. أنشئ مشروعاً جديداً في [Supabase Dashboard](https://supabase.com/dashboard).
2. من **Project Settings -> Database**:
   - انسخ **Transaction/Session Pooler URL** إلى متغير `SUPABASE_DATABASE_URL` (مناسب لتشغيل Hostinger Node.js المستمر).
   - انسخ **Direct Connection URL** إلى متغير `SUPABASE_DIRECT_DATABASE_URL` (للتوافق مع `drizzle-kit push` والترحيل المباشر).
3. من **Project Settings -> API Keys**:
   - انسخ `Project URL` إلى `SUPABASE_URL` و `VITE_SUPABASE_URL`.
   - انسخ `Publishable Key` (`anon public`) إلى `SUPABASE_PUBLISHABLE_KEY` و `VITE_SUPABASE_PUBLISHABLE_KEY`.
   - انسخ `Secret Key` (`service_role`) إلى `SUPABASE_SECRET_KEY` (سري للخادم فقط، يُمنع وضعه في المتصفح).

---

## 2. تطبيق ملفات الـ Migrations (SQL + RLS + Storage)

نفّذ ملفات الهجرة الموجودة في `/supabase/migrations/` بالترتيب داخل **Supabase SQL Editor** (أو عبر `psql "$SUPABASE_DIRECT_DATABASE_URL"`):

1. `001_profiles_supabase_auth.sql` — جداول المستخدمين، الأدوار (`SUPER_ADMIN`, `ADMIN`, `MANAGER`, `RECEPTION`, `SALES`, `LAUNDRY_OPS`, `DELIVERY`, `ACCOUNTANT`, `CUSTOMER`) وربط `supabase_user_id`.
2. `002_catalog_fabrics_availability.sql` — الأقسام الستة (بدون سجاد)، المنتجات، الأقمشة المركزية (`fabrics`)، `item_fabrics`، و`service_availability`.
3. `003_orders_snapshots_whatsapp_outbox.sql` — حقول الحجز واللقطات المرجعية ومخرجات إرسال واتساب (`recipient_role`, `recipient_phone`, `provider_mode`).
4. `004_storage_buckets.sql` — إنشاء حاويات التخزين (`order-media` خاصة و`catalog-media` عامة).
5. `005_rls_policies.sql` — سياسات الحماية Row-Level Security (RLS) للوصول المقيّد.

ملاحظة: عند تشغيل الخادم أول مرة (`npm start` أو `npm run build`), يقوم `ensureDatabaseSchema()` و `runFullSeed()` تلقائياً بمزامنة المخطط وبذر البيانات الافتراضية دون حذف أي بيانات موجودة.

---

## 3. تفعيل Google Sign-In عبر Supabase Auth

1. في لوحة **Supabase -> Authentication -> Providers -> Google**:
   - فعّل Google Provider وأدخل `Client ID` و `Client Secret` من Google Cloud Console.
2. في Google Cloud Console، أضف Authorized Redirect URI:
   - `https://<YOUR-PROJECT-REF>.supabase.co/auth/v1/callback`
3. في **Supabase -> Authentication -> URL Configuration**:
   - اضبط `Site URL` على `https://ghaymalaundary.store`
   - أضف ضمن `Redirect URLs`:
     - `https://ghaymalaundary.store/login`
     - `https://www.ghaymalaundary.store/login`
     - `http://localhost:3000/login` (للاختبار المحلي)
4. نظام غيمة لوندري **لا يتيح التسجيل العام**؛ يجب أن يكون بريد Google مسجلاً مسبقاً في `profiles` مع دوره الإداري في `user_roles` (أو مطابقاً لبريد المدير العام المعتمد) ليتم منحه الجلسة تلقائياً عبر `/api/auth/supabase-session`.
5. تسجيل دخول الشقق الرسمي (`@ghaima.com`) يعمل محلياً عبر `SESSION_SECRET` + `HttpOnly cookie (ghm_session)` ويتم مزامنته تلقائياً مع Supabase Auth عند توفر `SUPABASE_SECRET_KEY`.

---

## 4. حاويات التخزين (Supabase Storage)

- **`order-media` (Private)**: لصور استلام وتجهيز وتسليم طلبات العملاء. يتم عرضها حصراً عبر روابط موقعة مؤقتة (`Signed URLs` مدتها 5 دقائق) ويتم حذفها تلقائياً بعد **48 ساعة** من تحويل حالة الطلب إلى `Delivered`.
- **`catalog-media` (Public)**: لصور أقسام الخدمات والمنتجات المرفوعة من لوحة الإدارة.

---

## 5. ربط WhatsApp (تنبيه الإدارة `07887771110` ومراسلة العملاء)

1. لتفعيل الإرسال التلقائي في الخلفية عبر **Meta WhatsApp Business Cloud API**:
   - عيّن `WHATSAPP_ACCESS_TOKEN`
   - عيّن `WHATSAPP_PHONE_NUMBER_ID`
   - عيّن `WHATSAPP_BUSINESS_ACCOUNT_ID`
   - عيّن `WHATSAPP_VERIFY_TOKEN` و `WHATSAPP_APP_SECRET`
   - عيّن `BUSINESS_WHATSAPP_NUMBER="07887771110"`
2. في حال عدم توفير مفاتيح Meta، يوفر النظام **رابطاً مباشراً فوري التنفيذ (`wa.me/9647887771110`)** مع نص تفاصيل الطلب الكامل عند إتمام الحجز وفي لوحة الطلبات لإرساله بضغطة واحدة، بالإضافة إلى **ربط WhatsApp Web QR** لمراسلة العملاء.

---

## 6. متغيرات البيئة المطلوبة في Hostinger

| المتغير | الغرض | سرّي؟ |
|---|---|---|
| `PORT` | منفذ التشغيل (افتراضي `3000`) | لا |
| `NODE_ENV` | `production` | لا |
| `APP_URL` | `https://ghaymalaundary.store` | لا |
| `CORS_ALLOWED_ORIGINS` | `https://ghaymalaundary.store,https://www.ghaymalaundary.store` | لا |
| `SESSION_SECRET` | سرّ توقيع جلسات الشقق (`32+` خانة عشوائية) | نعم |
| `SUPABASE_URL` / `VITE_SUPABASE_URL` | رابط مشروع Supabase | لا |
| `SUPABASE_PUBLISHABLE_KEY` / `VITE_SUPABASE_PUBLISHABLE_KEY` | المفتاح العام (`anon`) | لا |
| `SUPABASE_SECRET_KEY` | مفتاح الخدمة السري للخادم | **نعم (خادم فقط)** |
| `SUPABASE_DATABASE_URL` | رابط PostgreSQL Pooler للتشغيل | **نعم** |
| `SUPABASE_DIRECT_DATABASE_URL` | رابط PostgreSQL المباشر للـ Migrations | **نعم** |
| `SUPABASE_ORDER_MEDIA_BUCKET` | اسم حاوية صور الطلبات (`order-media`) | لا |
| `SUPABASE_CATALOG_MEDIA_BUCKET` | اسم حاوية صور الكتالوج (`catalog-media`) | لا |
| `WHATSAPP_ACCESS_TOKEN` | توكن Meta Cloud API | **نعم (خادم فقط)** |
| `WHATSAPP_PHONE_NUMBER_ID` | معرف رقم واتساب لدى Meta | لا |
| `WHATSAPP_APP_SECRET` | للتحقق من توقيع Webhook HMAC-SHA256 | **نعم** |
| `WHATSAPP_VERIFY_TOKEN` | توكن التحقق من Webhook لدى Meta | **نعم** |
| `BUSINESS_WHATSAPP_NUMBER` | رقم إشعارات الحجز للإدارة (`07887771110`) | لا |

---

## 7. أوامر البناء والتشغيل في Hostinger

```bash
npm install
npm run build
npm start
```

ملاحظة: السكربت `"start"` في `package.json` يشغّل `node server.ts` أو النسخة المجمعة حسب إعدادات Hostinger (تأكد من استخدام Node 20/22+ وإتاحة `tsx` إذا لم يُجمع ملف السيرفر). للتحقق من صحة التشغيل بعد الرفع افتح:
`GET /api/health` -> يجب أن يعيد `status: "ok"` و `databaseConfigured: true` و `businessWhatsapp: "07887771110"`.
