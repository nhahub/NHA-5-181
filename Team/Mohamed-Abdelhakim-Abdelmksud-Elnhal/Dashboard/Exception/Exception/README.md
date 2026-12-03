# ExceptionDesk — Dashboard (الـ 4 Views كاملين)

تم بناء الأربع Views من `dashboard.md`، وبينهم تابات فوق تحت الـ guardrail bar:

1. **Operations** — KPI cards + جدول الاستثناءات بالفلاتر + Case Drawer (Approve/Reject/Retry).
2. **Guardrails** — تبديل Live/Dry-run، Sliders للحدود، وكيل-سويتشز لأنواع الاستثناءات.
3. **Store monitor** — شبكة المنتجات (`store.stock`) بالألوان حسب الكمية، جدول الأوردرات، جدول المدفوعات مع تمييز الـ orphan payments.
4. **Simulator lab** — فورم Checkout (عميل/منتج/كمية/Card أو COD)، تسليم كوريير لأوردرات الـ COD المفتوحة، و6 أزرار Chaos (1A, 1B, 2, 3, 4, 5).

## التشغيل

```bash
npm install
npm run dev
```

هيفتح على `http://localhost:5173`. الـ `.env` متظبط بالفعل بـ URL ومفتاح الـ anon بتوعك.

## قبل ما تشغّله، اتأكد من حاجتين مع عبد الله

1. **صلاحيات القراءة/الكتابة للـ anon key على schema الـ `system`** (`exceptions`, `approvals`, `decision_ledger`, `settings`) وعلى `store` (`stock`, `orders`, `payments`). لو الـ anon key معندوش RLS policy تسمح بالقراءة، هتشوف رسالة الخطأ تحت الـ KPI cards.
2. **`system.dashboard_kpis` view** — لسه مش موجودة في قاعدة البيانات. الداش بورد بيحاول يقراها، ولو مش لاقيها بيحسب نفس الأرقام (تقريبًا) في المتصفح كـ fallback. لو عايزين الـ view الحقيقية، فيه ملف جاهز: `sql/001_dashboard_kpis_view.sql` — **محتاج مراجعة عبد الله** قبل ما يتشغّل على القاعدة الحقيقية.

## ⚠️ نقطة محتاجة قرار من عمرو

- رقم **auto-fix rate %** في الكارت الرابع، ورقم **hours saved** المذكور في المواصفات الأصلية — دول من "المهام المقترحة" في ملفك، يعني الفريق لسه ما قررش تعريفهم النهائي. الداش بورد دلوقتي بيحسب auto-fix rate كـ "نسبة الحالات اللي اتحلت من غير ما القرار يكون `human`"، وده افتراض مؤقت بس. مفيش `hours_saved` في الكود خالص لحد ما يتحدد.

## زرار "Run reconciliation"

بيحاول طريقتين بالترتيب:
1. لو حطيت `VITE_N8N_WEBHOOK_BASE_URL` في `.env`، بيعمل POST لـ webhook جودي.
2. وإلا بيحاول يستدعي Postgres function اسمها `run_discovery()` — موجودة في `sql/002_run_discovery_function.sql` لو حبيتوا تضيفوها.

لو الاتنين مش موجودين، الزرار بيعمل refresh للبيانات بس من غير ما يكتشف حاجة جديدة.

## الأمان

- الـ `.env` فيه الـ **anon/publishable key** بس (`sb_publishable_...`) — ده آمن إنه يبقى في كود الفرونت إند. **متحطش service_role key هنا أو في أي مكان في الكود** ده بيدي صلاحية كاملة على القاعدة.
- أي عملية "Approve & Execute" بتتأكد الأول من `system.settings.mode`: لو `dry_run` بتسجل في الـ ledger من غير ما تلمس جداول `store`. لو `live` بتنفذ فعليًا (خصم/إضافة `qty`، تحديث حالة الأوردر، تحديث حالة الدفع).

## حاجة تانية محتاجة مراجعة عبد الله

View 3 والـ checkout/courier في View 4 بيعتمدوا على عمودين (`method`, `delivered_at`) في `store.orders` مش ظاهرين في الـ snapshot اللي بعته (`database_tables_with_queries.md` بيوريهم من غير الأعمدة دي). فيه ملف `sql/003_store_orders_columns.sql` بيضيفهم بـ `ADD COLUMN IF NOT EXISTS` لو مش موجودين بالفعل — **محتاج يشغّله عبد الله ويتأكد منه**، مش إنت، عشان ده جدول `store` بتاعه.

## اختبار سريع

1. من تاب **Simulator lab**، دوس على أي زرار Chaos (مثلاً `1B`).
2. روح تاب **Operations** → هتلاقي استثناء جديد ظهر لايڤ من غير refresh (بفضل Supabase Realtime).
3. دوس على الصف → Case Drawer هيفتح، لو الحالة `awaiting_approval` جرب `Approve & execute` وإنت في `dry_run` الأول عشان تتأكد إنه بيسجل في الـ ledger من غير ما يلمس `store`.
