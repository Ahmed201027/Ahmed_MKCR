# Cloudflare — الهيدرز الأمنية والدومين

GitHub Pages **مش بيسمح** بإضافة HTTP headers. عشان تحصل على HSTS و X-Frame-Options وغيرهم، لازم يبقى الموقع ورا Cloudflare (الخطة المجانية كفاية).

> ملف `_headers` اللي جنب الملف ده بيتقرأ تلقائي على **Cloudflare Pages** و **Netlify**، لكن **مش** على GitHub Pages. على GitHub Pages بتعمل الهيدرز بـ Transform Rules زي ما تحت.

---

## 1) ضيف الموقع على Cloudflare

1. اعمل حساب على [dash.cloudflare.com](https://dash.cloudflare.com).
2. **Add a site** → اكتب الدومين بتاعك → اختار الخطة **Free**.
3. Cloudflare هيعرضلك **Nameservers** (زي `ada.ns.cloudflare.com`).
4. روح لمزوّد الدومين اللي اشتريت منه، وغيّر الـ Nameservers للاتنين اللي Cloudflare أداهم لك.
5. استنى من دقايق لساعات لحد ما الحالة تبقى **Active**.

## 2) وجّه الدومين على GitHub Pages

في Cloudflare → **DNS → Records**:

| Type | Name | Content | Proxy |
|---|---|---|---|
| CNAME | `www` | `USERNAME.github.io` | ✅ Proxied (برتقالي) |
| CNAME | `@` | `USERNAME.github.io` | ✅ Proxied |

(لو `@` مش بيقبل CNAME، استخدم **CNAME Flattening** أو حط A records من GitHub.)

بعدين في GitHub → الريبو → **Settings → Pages → Custom domain** → اكتب الدومين → **Save** → فعّل **Enforce HTTPS**.

## 3) SSL

- **SSL/TLS → Overview** → اختار **Full**.
- **SSL/TLS → Edge Certificates** → فعّل:
  - **Always Use HTTPS**
  - **Automatic HTTPS Rewrites**
  - **HSTS** → `max-age = 31536000`، وفعّل `Include subdomains`.

## 4) الهيدرز بـ Transform Rules

**Rules → Transform Rules → Modify Response Header → Create rule**

- **Rule name**: `Security headers`
- **When incoming requests match**: `All incoming requests`
- **Then... Set static** → ضيف كل هيدر لوحده (Add → Set static):

| Header name | Value |
|---|---|
| `Strict-Transport-Security` | `max-age=31536000; includeSubDomains` |
| `X-Content-Type-Options` | `nosniff` |
| `X-Frame-Options` | `DENY` |
| `Referrer-Policy` | `strict-origin-when-cross-origin` |
| `Permissions-Policy` | `camera=(), microphone=(), geolocation=(), payment=(), usb=()` |
| `Content-Security-Policy` | `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob: https://*.supabase.co; media-src 'self' blob: https://*.supabase.co; connect-src 'self' https://*.supabase.co wss://*.supabase.co; font-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'; upgrade-insecure-requests` |
| `Cross-Origin-Opener-Policy` | `same-origin` |

اضغط **Deploy**.

> لو الصور أو الفيديو مش ظاهرين بعد كده، ابص على Console (F12): لو الرسالة `Refused to load ... violates Content-Security-Policy`، يبقى محتاج تضيف مصدر الصور في `img-src`.

## 5) تأكد إن الهيدرز شغالة

افتح [securityheaders.com](https://securityheaders.com) واكتب الدومين. المفروض تلاقي تقييم عالي، وكل الهيدرز اللي فوق ظاهرة.

---

## 6) حماية إضافية (اختياري)

- **Security → WAF → Rate limiting rules**: قاعدة على مسار `/auth/v1/token` (لو عملت دومين مخصص لـ Supabase) أو على صفحة الدخول بتاعتك: 10 طلبات / 10 دقايق لكل IP.
- **Security → Bots**: فعّل **Bot Fight Mode**.
- **Scrape Shield → Email Address Obfuscation**: اختياري.

> ملاحظة مهمة: تسجيل الدخول بيتم على دومين Supabase (`xxx.supabase.co`) مش على دومين موقعك، فقواعد Cloudflare على دومينك مش هتحمي صفحة الدخول نفسها. الحماية الحقيقية للدخول هي Rate Limits و CAPTCHA جوه Supabase (شوف README خطوة 6).
