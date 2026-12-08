# دليل تشغيل ونشر غيمة لوندري على استضافة Hostinger (Node.js) + Firebase

## 1. إعداد تطبيق Node.js في لوحة تحكم Hostinger (hPanel)
1. افتح **Websites -> Manage -> Node.js Web App** (أو **Deploy Node.js App**).
2. اختر إصدار **Node.js 20 LTS** أو **Node.js 22 LTS**.
3. اضبط أوامر البناء والتشغيل كما يلي:
   - **Build Command:** `npm run build`
   - **Entry File:** `server.js`
   - **Start Command:** `npm start` (يعمل على `node server.js` تلقائياً)
4. أثناء البناء (`npm run build`) يتم إنتاج:
   - مجلد `dist/` لملفات الواجهة والـ PWA.
   - ملف `server.js` كنقطة تشغيل Node.js جاهزة للإنتاج.

## 2. متغيرات البيئة المطلوبة في Hostinger (Environment Variables)
أضف المتغيرات التالية من لوحة Hostinger (استخدم قيمك الحقيقية ولا ترفع ملف `.env` عاماً):

- `NODE_ENV=production`
- `APP_URL=https://ghaymalaundary.store`
- `CORS_ALLOWED_ORIGINS=https://ghaymalaundary.store,https://www.ghaymalaundary.store`
- `SESSION_SECRET=` (سلسلة عشوائية طويلة من 32+ حرف لحفظ جلسات دخول الإيميل الرسمي للشقق)
- `SUPER_ADMIN_EMAIL=muhamadalabraz@gmail.com`

### قاعدة بيانات PostgreSQL
اختر إحدى الطريقتين:
- **الطريقة الأولى (رابط واحد):**
  - `DATABASE_URL=postgresql://USER:PASSWORD@HOST:5432/DB_NAME?sslmode=require`
- **الطريقة الثانية (حقول منفصلة):**
  - `SQL_HOST`, `SQL_PORT=5432`, `SQL_USER`, `SQL_PASSWORD`, `SQL_DB_NAME`, `SQL_SSL=true`

ثم شغّل تهيئة الجداول والبذر لمرة واحدة (أو اترك الخادم يبذر البيانات الأساسية تلقائياً بعد إنشاء الجداول):
```bash
npm run db:push
npm run db:seed
```
*(أو نفّذ ملف `database/ghaima_schema_and_roles.sql` داخل قاعدة PostgreSQL).*

### إعداد Firebase على Hostinger
1. من **Firebase Console -> Project Settings -> Service accounts -> Generate new private key**، احصل على ملف JSON لحساب الخدمة، ثم أضف أحد الخيارين في Hostinger Environment Variables:
   - `FIREBASE_SERVICE_ACCOUNT_JSON=` (محتوى JSON كاملاً أو بصيغة Base64)
   - أو:
     - `FIREBASE_PROJECT_ID=`
     - `FIREBASE_CLIENT_EMAIL=`
     - `FIREBASE_PRIVATE_KEY=`
2. من **Firebase Console -> Authentication -> Settings -> Authorized domains**:
   أضف الدومين:
   - `ghaymalaundary.store`
   - `www.ghaymalaundary.store`
   - وأي دومين معاينة خاص بـ Hostinger (`.hostingersite.com` / `.hstgr.io`) لكي يعمل تسجيل الدخول عبر Google بنجاح.
3. لنشر قواعد أمان Firestore وStorage عبر Firebase CLI:
```bash
firebase deploy --only firestore:rules,storage
```

## 3. فحص التشغيل
بعد التشغيل يمكنك التحقق من صحة الخادم عبر:
`https://ghaymalaundary.store/api/health`
