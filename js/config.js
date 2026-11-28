/* ==========================================================================
   Ahmed_MKCR — ملف الإعدادات الوحيد
   عدّل من هنا بس: اسم الموقع، بيانات Supabase، حدود الملفات.
   مفيش أي أسرار (secrets) في الملف ده — المفتاح العام anon key آمن للنشر.
   ========================================================================== */

window.SITE_CONFIG = {
  /* ---------- اسم الموقع (غيّره من هنا وبس) ---------- */
  siteName: "Ahmed_MKCR",
  siteTagline: "مودات ماين كرافت",
  siteDescription: "موقع مودات ماين كرافت — مودات وباقات مختارة، تحميل مباشر، وتعليقات.",

  /* ---------- Supabase ---------- */
  /* الخطوات: Supabase → Settings → API، والصق الرابط والمفتاح العام هنا.
     سيبهم فاضيين عشان الموقع يشتغل في الوضع التجريبي على جهازك. */
  supabaseUrl: "https://xcoqcyopzumvpyznqkqz.supabase.co",
  supabaseAnonKey: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Inhjb3FjeW9wenVtdnB5em5xa3F6Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU4NjcyMjIsImV4cCI6MjExMTQ0MzIyMn0.xuAjzVZ5obvnHQZzaOkWeqPRJgYS14jbNdGaXvrgISU",

  /* "auto" = وضع تجريبي لو supabaseUrl فاضي، وربط حقيقي لو مليان.
     "off" = ربط حقيقي دايمًا. "on" = تجريبي دايمًا. */
  demoMode: "auto",

  /* ---------- حدود الملفات ---------- */
  limits: {
    imageMB: 5,
    videoMB: 25,
    modMB: 50,
    externalMaxMB: 2048,
    imagesPerPost: 6,
    titleMax: 120,
    bodyMax: 8000,
    commentMax: 1000
  },

  /* ---------- إعدادات عامة ---------- */
  pageSize: 9,
  contactEmail: "",

  /* روابط التواصل (سيبها فاضية لو مش عايزها تظهر) */
  social: {
    youtube: "",
    discord: "",
    telegram: ""
  },

  /* إعلانات: مفعّلة بعدين. الإعلان لازم يكون صورة من assets/ads/ أو رابط https لصورة */
  ads: {
    enabled: false,
    image: "",
    link: "",
    alt: "إعلان"
  }
};
