# المراجعة الأمنية — Security Review

**التاريخ / Date:** 28 ديسمبر 2026
**النطاق / Scope:** قاعدة البيانات (Postgres + RLS)، المصادقة، سياسات التخزين، ودورة نشر المحتوى (بوستات، ألعاب، تعليقات).
**الحكم / Verdict:** عدّى — **PASS**. مفيش ثغرة صلاحيات ولا طريق تصعيد، والنشر مقفول صح.

> المراجعة دي بتوصّف الحالة وقت التاريخ اللي فوق. أي تغيير في السياسات أو التريجرات أو إعدادات المصادقة بعد كده محتاج إعادة فحص.

## ١) اللي اتأكدنا منه

- **الأدوار:** الدور بيتحط `user` وقت التسجيل. بيرتفع لـ`owner` في حالة واحدة بس: لو إيميل الحساب الجديد مطابق للإيميل المحفوظ في `site_settings.owner_email`. الجدول ده عليه RLS ومفيش عليه ولا سياسة (deny-all)، والدالة الوحيدة اللي بتقراه `SECURITY DEFINER` بـ`search_path` مثبّت على `public`. يعني محدش يقدر يعدّل إيميل المالك، وبالتالي مفيش طريق لتصعيد الصلاحيات.
- **تريجر التسجيل:** `on_auth_user_created` (AFTER INSERT على `auth.users`) بينفّذ `handle_new_user()`. الدالة **مش** بتقرا `role` من `raw_user_meta_data`؛ الحاجة الوحيدة اللي بتتقري من الميتاداتا هي `username`، وبتتنضف (`trim`/`nullif`) وبتتقص على ٢٤ حرف وبتتعامل مع التكرار. أي حد يسجّل بـ`{"role":"owner"}` هياخد بروفايل `role='user'`.
- **حماية الدور:** تريجر `protect_role` بيرفض أي تغيير في `profiles.role` إلا من المالك، و`set_user_role()` بترفض تغيير دور النفس وبترفض `owner` كهدف. جدول `profiles` مفيهوش إيميل ولا تليفون.
- **النشر:** البوستات والألعاب بتتدخل بحالة `pending` مفروضة بـCHECK؛ صاحب المحتوى مش يقدر ينشر نفسه ولا يوافق على اللي رافعه. تريجر `protect_post_author` بيمنع تغيير كاتب البوست حتى من المودريتور.
- **المودريشن:** الدخول لصفحات الإدارة مقفول على `is_staff()`، وكل الدوال الحساسة `SECURITY DEFINER` بـ`search_path` مثبّت (مفيش search_path hijack).
- **التعليقات واللايكات:** مربوطة بـ`auth.uid()`؛ التعليق مقبول بس على بوست منشور أو بوست بتاع صاحبه.
- **التخزين:** كل رفع لازم يكون جوه فولدر الـuid بتاع المستخدم، ومحدش يقدر يكتب في فولدر غيره. الحذف لصاحب الفولدر أو للإدارة بس.
- **فحص لايف (قراءة بس، مفيش أي تعديل):** anon يقرا `profiles` → رجع أعمدة id / username / role / created_at بس، مفيش إيميل. anon يقرا بوستات مسودة → فاضي. anon ينشر بوست → 401. anon يعدّل صف مش بتاعه → صفر صفوف. دور المالك زي ما هو بعد كل المحاولات.
- **إعدادات المصادقة:** تأكيد الإيميل **شغال**، أقل طول باسورد ٨، حماية الباسوردات المسرّبة شغالة.

## ٢) مخاطر متبقية (مش بتمنع النشر)

1. **الدور بيتوهب لحظة إنشاء الحساب، مش لحظة تأكيد الإيميل.** النهاردة مش خطر لأن الدخول مقفول لحد التأكيد. **لو تأكيد الإيميل اتقفل يوم، أي حد يسجّل بإيميل المالك وياخد الصلاحية في أول ثانية.** سيب تأكيد الإيميل شغال دايمًا، والأفضل تنقل منح `owner` لحظة التأكيد أو تعملها بإيدك.
2. مفيش طريقة تعمل مالك تاني من التطبيق، ومفيش رجوع لو المالك غيّر دوره بنفسه. متلمسش حساب المالك.
3. كل المستخدمين وأدوارهم مقروءة للعامة — يعني مين admin ومين moderator معروف. مش بيانات خاصة، بس ممكن تخفيها لو مش عايز.
4. سياسة `posts staff update` مكتوبة لدور `public` بدل `authenticated` — تجميلي، الحماية الفعلية من `is_staff()`.
5. كل الملفات المرفوعة مقروءة لأي حد يعرف مسارها. متحطش في `media` أو `mods` أي حاجة خاصة.
6. الاسم بيختاره المستخدم وقت التسجيل — حد يقدر يسمي نفسه زي اسم الإدارة (انتحال شكلي، مش صلاحيات).

## ٣) ملاحظة إضافية (من لوحة Supabase)

لوحة Supabase بتنبّه إن فيه سياسة SELECT واسعة على `storage.objects` بتسمح للعملاء إنهم يعملوا list لكل الملفات في الـbucket (ظاهرة في bucket `games-media`). دي مش ثغرة صلاحيات، بس بتكشف قايمة الملفات بدل ما تحتاج مسار كل ملف. متغيّرتش وقت المراجعة.

## ٤) إعادة الفحص

الاستعلامات دي read-only وتتقدر تتشغّل من SQL Editor:

```sql
-- السياسات
select tablename, policyname, roles, cmd from pg_policies
where schemaname = 'public' order by tablename, policyname;

-- التريجرات
select t.tgname, c.relname, pg_get_triggerdef(t.oid)
from pg_trigger t join pg_class c on c.oid = t.tgrelid
where not t.tgisinternal order by c.relname, t.tgname;

-- الدوال
select p.proname, p.prosecdef, p.proconfig, pg_get_functiondef(p.oid)
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' order by p.proname;

-- جدول إعدادات المالك
select c.relrowsecurity, c.relforcerowsecurity,
       (select count(*) from pg_policies where tablename = 'site_settings') as policies
from pg_class c where c.relname = 'site_settings';
```

---

## English summary

**Verdict: PASS.** No privilege-escalation path, and no way to publish without moderation.

- Role is hardcoded to `user` at signup. It becomes `owner` only when the new account's email matches the owner email stored in `site_settings`, a table with RLS on, no policies at all, and read only by a `SECURITY DEFINER` function with `search_path` pinned to `public`. Nobody can change the owner email, so nobody can claim `owner` through signup. The signup trigger never reads `role` from user metadata; only `username` is taken from metadata, trimmed and length-capped.
- `protect_role` blocks role changes on `profiles` except by the owner, and `set_user_role()` refuses self-changes and refuses `owner` as a target. `profiles` stores no email or phone.
- Posts and games insert as `pending` (enforced by a CHECK); authors cannot publish or approve their own content, and `protect_post_author` blocks changing a post's author even for moderators.
- Staff pages are gated by `is_staff()`; sensitive functions are `SECURITY DEFINER` with a pinned `search_path`.
- Storage uploads are confined to the user's own uid folder; deletion is limited to the folder owner or staff.

**Residual risks (none blocking):**
1. The role is granted when the account is created, not when the email is confirmed. Safe today because sign-in is blocked until confirmation, but email confirmation must stay on. Granting `owner` at confirmation time (or by hand) would be stronger.
2. There is no second-owner path and no recovery if the owner changes their own role.
3. The user list and roles are publicly readable (who is admin/moderator is visible).
4. One staff policy targets `public` instead of `authenticated` (cosmetic; `is_staff()` does the real work).
5. Uploaded files are readable by anyone who knows the path.
6. Usernames are self-chosen, so display-name impersonation of staff is possible (cosmetic, grants nothing).

**Note:** the Supabase dashboard flags a broad SELECT policy on `storage.objects` that lets clients list every file in a bucket (seen on `games-media`). It exposes the file list, not privileges. Left unchanged at review time.

**This document intentionally contains no keys, tokens, or account details.**
