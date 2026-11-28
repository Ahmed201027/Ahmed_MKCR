/* ==========================================================================
   Ahmed_MKCR — app.js
   النواة المشتركة: الإعدادات، الحماية، التنقل، حالة الدخول، طبقة الـ API.
   طبقة الـ API ليها تنفيذين: Supabase (حقيقي) والوضع التجريبي (localStorage).
   ========================================================================== */

(function () {
  "use strict";

  var CFG = Object.assign({
    siteName: "Ahmed_MKCR",
    siteTagline: "مودات ماين كرافت",
    siteDescription: "",
    supabaseUrl: "",
    supabaseAnonKey: "",
    demoMode: "auto",
    pageSize: 9,
    limits: { imageMB: 5, videoMB: 25, modMB: 50, imagesPerPost: 6, titleMax: 120, bodyMax: 8000, commentMax: 1000 },
    contactEmail: "",
    social: {},
    ads: { enabled: false }
  }, window.SITE_CONFIG || {});

  var DEMO = CFG.demoMode === "on" || (CFG.demoMode !== "off" && !CFG.supabaseUrl);

  /* ======================================================================
     1) أدوات الحماية
     ====================================================================== */

  var ESC_MAP = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;", "`": "&#96;", "=": "&#61;", "/": "&#47;" };

  /* كل نص جاي من المستخدم لازم يعدي من هنا قبل ما يتحط في HTML */
  function esc(value) {
    return String(value == null ? "" : value).replace(/[&<>"'`=\/]/g, function (c) { return ESC_MAP[c]; });
  }

  /* روابط آمنة بس: مسار محلي، أو https://*.supabase.co، أو data:image / blob: */
  function safeUrl(value) {
    var s = String(value || "").trim();
    if (!s) return "";
    if (s.indexOf("//") === 0) return "";
    if (/^[a-z][a-z0-9+.\-]*:/i.test(s)) {
      if (/^https:\/\//i.test(s)) {
        try {
          var host = new URL(s).hostname;
          if (/(^|\.)supabase\.co$/i.test(host)) return s;
        } catch (e) { return ""; }
        return "";
      }
      if (/^data:image\//i.test(s) || /^blob:/i.test(s)) return s;
      return "";
    }
    return s;
  }

  /* منع عرض الموقع داخل iframe (بديل JS لـ X-Frame-Options على GitHub Pages) */
  function frameBust() {
    try {
      if (window.top && window.top !== window.self) {
        window.top.location = window.self.location.href;
      }
    } catch (e) { document.documentElement.style.display = "none"; }
  }

  /* ======================================================================
     2) DOM وأدوات واجهة
     ====================================================================== */

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  function h(tag, attrs) {
    var node = document.createElement(tag);
    var kids = Array.prototype.slice.call(arguments, 2);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        var v = attrs[k];
        if (v == null || v === false) return;
        if (k === "class") node.className = v;
        else if (k === "text") node.textContent = v;
        else if (k.indexOf("on") === 0 && typeof v === "function") node.addEventListener(k.slice(2), v);
        else if (v === true) node.setAttribute(k, "");
        else node.setAttribute(k, v);
      });
    }
    kids.forEach(function (kid) {
      if (kid == null || kid === false) return;
      node.appendChild(typeof kid === "string" ? document.createTextNode(kid) : kid);
    });
    return node;
  }


  var SVGNS = "http://www.w3.org/2000/svg";
  var ICONS = {
    download: "M12 3v12m0 0l-4-4m4 4l4-4M5 21h14",
    heart: "M12 20s-7-4.35-7-9a4 4 0 017-2.65A4 4 0 0119 11c0 4.65-7 9-7 9z",
    comment: "M21 12a8 8 0 01-8 8H7l-4 3v-6.5A8 8 0 0113 4a8 8 0 018 8z",
    search: "M11 19a8 8 0 100-16 8 8 0 000 16zm10 2l-4.35-4.35",
    upload: "M12 21V9m0 0l-4 4m4-4l4 4M5 3h14",
    play: "M8 5v14l11-7z",
    lock: "M6 10V8a6 6 0 1112 0v2M5 10h14v10H5z",
    check: "M4 12l5 5L20 6",
    close: "M6 6l12 12M18 6L6 18",
    shield: "M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6l7-3z"
  };

  /* أيقونة SVG من غير أي خط أيقونات خارجي */
  function icon(name, size) {
    var svg = document.createElementNS(SVGNS, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("width", String(size || 16));
    svg.setAttribute("height", String(size || 16));
    svg.setAttribute("fill", name === "heart" ? "currentColor" : "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "2");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("class", "ic");
    var p = document.createElementNS(SVGNS, "path");
    p.setAttribute("d", ICONS[name] || "");
    svg.appendChild(p);
    return svg;
  }

  var toastWrap = null;
  function toast(message, type) {
    if (!toastWrap) {
      toastWrap = h("div", { class: "toast-wrap", role: "status", "aria-live": "polite" });
      document.body.appendChild(toastWrap);
    }
    var t = h("div", { class: "toast toast-" + (type || "info") }, message);
    toastWrap.appendChild(t);
    setTimeout(function () {
      t.classList.add("is-out");
      setTimeout(function () { if (t.parentNode) t.parentNode.removeChild(t); }, 260);
    }, 3600);
  }

  var NUM = new Intl.NumberFormat("ar-EG-u-nu-latn");
  function fmtNum(n) { return NUM.format(Number(n) || 0); }

  function fmtSize(bytes) {
    var b = Number(bytes) || 0;
    if (b < 1024) return b + " بايت";
    if (b < 1048576) return (b / 1024).toFixed(0) + " كيلو";
    return (b / 1048576).toFixed(1) + " ميجا";
  }

  function fmtDate(iso) {
    if (!iso) return "";
    try {
      return new Intl.DateTimeFormat("ar-EG-u-nu-latn", { day: "numeric", month: "long", year: "numeric" }).format(new Date(iso));
    } catch (e) { return ""; }
  }

  function relTime(iso) {
    if (!iso) return "";
    var diff = (Date.now() - new Date(iso).getTime()) / 1000;
    if (diff < 60) return "الآن";
    if (diff < 3600) return "قبل " + Math.floor(diff / 60) + " دقيقة";
    if (diff < 86400) return "قبل " + Math.floor(diff / 3600) + " ساعة";
    if (diff < 604800) return "قبل " + Math.floor(diff / 86400) + " يوم";
    return fmtDate(iso);
  }

  /* ======================================================================
     3) التحقق من المدخلات (Front-end validation)
     ملاحظة: التحقق الحقيقي كمان موجود في قاعدة البيانات (constraints + RLS).
     ====================================================================== */

  var V = {
    email: function (v) { return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(v).trim()) && String(v).length <= 254; },
    password: function (v) { return String(v).length >= 8 && /[A-Za-z]/.test(v) && /[0-9]/.test(v); },
    username: function (v) {
      var s = String(v).trim();
      return s.length >= 3 && s.length <= 24 && /^[\p{L}\p{N}_.\- ]+$/u.test(s);
    },
    title: function (v) {
      var s = String(v).trim();
      return s.length >= 4 && s.length <= CFG.limits.titleMax;
    },
    body: function (v) {
      var s = String(v).trim();
      return s.length >= 20 && s.length <= CFG.limits.bodyMax;
    },
    comment: function (v) {
      var s = String(v).trim();
      return s.length >= 1 && s.length <= CFG.limits.commentMax;
    }
  };

  function passwordScore(pw) {
    var s = 0;
    if (pw.length >= 8) s++;
    if (pw.length >= 12) s++;
    if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) s++;
    if (/[0-9]/.test(pw)) s++;
    if (/[^A-Za-z0-9]/.test(pw)) s++;
    return Math.min(s, 4);
  }

  var FILE_RULES = {
    image: { ext: ["jpg", "jpeg", "png", "webp"], mime: ["image/jpeg", "image/png", "image/webp"], mb: CFG.limits.imageMB, label: "صورة (jpg, png, webp)" },
    video: { ext: ["mp4"], mime: ["video/mp4"], mb: CFG.limits.videoMB, label: "فيديو (mp4)" },
    mod: { ext: ["mcaddon", "mcpack", "zip"], mime: [], mb: CFG.limits.modMB, label: "ملف مود (mcaddon, mcpack, zip)" }
  };

  function checkFile(file, kind) {
    var rule = FILE_RULES[kind];
    if (!file) return { ok: false, msg: "مفيش ملف" };
    var name = String(file.name || "");
    var ext = (name.split(".").pop() || "").toLowerCase();
    if (rule.ext.indexOf(ext) === -1) {
      return { ok: false, msg: "امتداد غير مسموح (" + ext + "). المسموح: " + rule.ext.join(", ") };
    }
    if (rule.mime.length && file.type && rule.mime.indexOf(file.type) === -1) {
      return { ok: false, msg: "نوع الملف مش مطابق للامتداد (" + file.type + ")" };
    }
    if (file.size === 0) return { ok: false, msg: "الملف فاضي" };
    if (file.size > rule.mb * 1024 * 1024) return { ok: false, msg: "الحجم أكبر من " + rule.mb + " ميجا" };
    return { ok: true, ext: ext };
  }

  function safeFileName(name) {
    return String(name || "file")
      .replace(/[^\w.\-]+/g, "-")
      .replace(/-+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(-80) || "file";
  }

  /* ======================================================================
     4) قفل المحاولات (UX) — 5 محاولات غلط = 15 دقيقة
     ⚠️ ده قفل في المتصفح بس. الحماية الحقيقية = rate limits في Supabase
        (Authentication → Rate Limits) + CAPTCHA. التفاصيل في README.
     ====================================================================== */

  var LOCK = { max: 5, minutes: 15 };

  function lockKey(email) { return "amkcr_lock_" + String(email || "").trim().toLowerCase(); }
  function getLock(email) {
    try {
      var raw = localStorage.getItem(lockKey(email));
      if (!raw) return { fails: 0, until: 0 };
      var o = JSON.parse(raw);
      return { fails: Number(o.fails) || 0, until: Number(o.until) || 0 };
    } catch (e) { return { fails: 0, until: 0 }; }
  }
  function setLock(email, o) {
    try { localStorage.setItem(lockKey(email), JSON.stringify(o)); } catch (e) { /* ignore */ }
  }
  function lockedLeft(email) {
    var s = getLock(email);
    var left = s.until - Date.now();
    return left > 0 ? left : 0;
  }
  function noteFail(email) {
    var s = getLock(email);
    s.fails = (s.fails || 0) + 1;
    if (s.fails >= LOCK.max) {
      s.until = Date.now() + LOCK.minutes * 60000;
      s.fails = 0;
    }
    setLock(email, s);
    return s;
  }
  function clearFails(email) { setLock(email, { fails: 0, until: 0 }); }

  /* ======================================================================
     5) تنفيذ Supabase
     ====================================================================== */

  function SupabaseAdapter() {
    var sb = null;
    var POST_SELECT = [
      "id", "title", "body", "category_id", "author_id", "status",
      "images", "video_path", "mod_path", "mod_name", "mod_size",
      "downloads", "likes_count", "comments_count", "created_at", "published_at", "review_note",
      "author:profiles!posts_author_id_fkey(username,role)",
      "category:categories(id,name,slug)"
    ].join(",");

    function ensure() {
      if (!sb) throw new Error("Supabase مش متظبط. راجع js/config.js");
      return sb;
    }

    function publicUrl(bucket, path, downloadName) {
      if (!path) return "";
      if (/^(https?:|data:|blob:|assets\/)/i.test(path)) return path;
      var opts = downloadName ? { download: downloadName } : undefined;
      var r = ensure().storage.from(bucket).getPublicUrl(path, opts);
      return (r && r.data && r.data.publicUrl) || "";
    }

    function mapPost(row) {
      if (!row) return null;
      var images = (row.images || []).map(function (p) { return publicUrl("media", p); }).filter(Boolean);
      return {
        id: row.id,
        title: row.title,
        body: row.body,
        categoryId: row.category_id,
        category: row.category ? { id: row.category.id, name: row.category.name, slug: row.category.slug } : null,
        authorId: row.author_id,
        author: row.author ? { username: row.author.username, role: row.author.role } : { username: "مستخدم", role: "user" },
        status: row.status,
        images: images,
        video: publicUrl("media", row.video_path),
        mod: {
          path: row.mod_path || "",
          name: row.mod_name || "",
          size: row.mod_size || 0,
          url: publicUrl("mods", row.mod_path, row.mod_name || true)
        },
        downloads: row.downloads || 0,
        likes: row.likes_count || 0,
        comments: row.comments_count || 0,
        createdAt: row.created_at,
        publishedAt: row.published_at,
        reviewNote: row.review_note || ""
      };
    }

    function cleanSearch(s) {
      return String(s || "").replace(/[%,()*\\]/g, " ").replace(/\s+/g, " ").trim().slice(0, 80);
    }

    return {
      isDemo: false,

      async init() {
        if (!window.supabase || !window.supabase.createClient) {
          throw new Error("مكتبة Supabase مش محمّلة (assets/vendor/supabase.js)");
        }
        sb = window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseAnonKey, {
          auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
        });
      },

      async currentUser() {
        var res = await ensure().auth.getUser();
        return (res && res.data && res.data.user) || null;
      },

      onAuthChange(cb) {
        ensure().auth.onAuthStateChange(function (_event, session) {
          cb(session && session.user ? session.user : null);
        });
      },

      async signIn(email, password) {
        var res = await ensure().auth.signInWithPassword({ email: email, password: password });
        if (res.error) throw res.error;
        return res.data.user;
      },

      async signUp(email, password, username) {
        var res = await ensure().auth.signUp({
          email: email,
          password: password,
          options: { data: { username: username } }
        });
        if (res.error) throw res.error;
        return { id: res.data.user && res.data.user.id, email: email, needsConfirm: !res.data.session };
      },

      async signOut() { await ensure().auth.signOut(); },

      async profile(id) {
        if (!id) return null;
        var res = await ensure().from("profiles").select("id,username,role,created_at").eq("id", id).maybeSingle();
        if (res.error || !res.data) return null;
        return { id: res.data.id, username: res.data.username, role: res.data.role, createdAt: res.data.created_at };
      },

      async listCategories() {
        var res = await ensure().from("categories").select("id,name,slug").order("name");
        if (res.error) throw res.error;
        return res.data || [];
      },

      async createCategory(name) {
        var slug = String(name).trim().toLowerCase().replace(/\s+/g, "-").replace(/[^\p{L}\p{N}\-]/gu, "").slice(0, 40);
        var res = await ensure().from("categories").insert({ name: String(name).trim(), slug: slug || ("cat-" + Date.now()) }).select().single();
        if (res.error) throw res.error;
        return res.data;
      },

      async deleteCategory(id) {
        var res = await ensure().from("categories").delete().eq("id", id);
        if (res.error) throw res.error;
      },

      async listPosts(opts) {
        opts = opts || {};
        var limit = opts.limit || CFG.pageSize;
        var page = opts.page || 0;
        var q = ensure().from("posts").select(POST_SELECT, { count: "exact" });
        if (opts.status) q = q.eq("status", opts.status);
        if (opts.authorId) q = q.eq("author_id", opts.authorId);
        if (opts.categoryId) q = q.eq("category_id", opts.categoryId);
        var s = cleanSearch(opts.search);
        if (s) q = q.or("title.ilike.%" + s + "%,body.ilike.%" + s + "%");
        q = q.order("created_at", { ascending: false }).range(page * limit, page * limit + limit - 1);
        var res = await q;
        if (res.error) throw res.error;
        var total = typeof res.count === "number" ? res.count : (res.data || []).length;
        return {
          items: (res.data || []).map(mapPost),
          total: total,
          page: page,
          hasMore: (page + 1) * limit < total
        };
      },

      async getPost(id) {
        var res = await ensure().from("posts").select(POST_SELECT).eq("id", id).maybeSingle();
        if (res.error) throw res.error;
        return mapPost(res.data);
      },

      async createPost(payload) {
        var user = await this.currentUser();
        if (!user) { var e = new Error("لازم تسجل دخول"); e.code = "no_session"; throw e; }
        var row = {
          title: payload.title,
          body: payload.body,
          category_id: payload.categoryId || null,
          author_id: user.id,
          // المالك بينشر على طول، أي حد تاني بيروح للمراجعة (والـ RLS بتفرض ده)
          status: payload.status === "approved" ? "approved" : "pending",
          published_at: payload.status === "approved" ? new Date().toISOString() : null,
          images: payload.images || [],
          video_path: payload.video || null,
          mod_path: payload.mod ? payload.mod.path : null,
          mod_name: payload.mod ? payload.mod.name : null,
          mod_size: payload.mod ? payload.mod.size : 0
        };
        var res = await ensure().from("posts").insert(row).select(POST_SELECT).single();
        if (res.error) throw res.error;
        return mapPost(res.data);
      },

      async updatePost(id, patch) {
        var row = {};
        if (patch.title != null) row.title = patch.title;
        if (patch.body != null) row.body = patch.body;
        if (patch.categoryId !== undefined) row.category_id = patch.categoryId;
        if (patch.reviewNote != null) row.review_note = patch.reviewNote;
        if (patch.status) {
          row.status = patch.status;
          row.published_at = patch.status === "approved" ? new Date().toISOString() : null;
        }
        var res = await ensure().from("posts").update(row).eq("id", id).select(POST_SELECT).single();
        if (res.error) throw res.error;
        return mapPost(res.data);
      },

      async setStatus(id, status, note) {
        return this.updatePost(id, { status: status, reviewNote: note || "" });
      },

      async deletePost(id) {
        var res0 = await ensure().from("posts").select("images,video_path,mod_path").eq("id", id).maybeSingle();
        var row = res0.data || {};
        var mediaPaths = (row.images || []).filter(function (p) { return p && !/^https?:/i.test(p); });
        if (row.video_path) mediaPaths.push(row.video_path);
        var res = await ensure().from("posts").delete().eq("id", id);
        if (res.error) throw res.error;
        if (mediaPaths.length) { await ensure().storage.from("media").remove(mediaPaths); }
        if (row.mod_path) { await ensure().storage.from("mods").remove([row.mod_path]); }
      },

      async incrementDownloads(id) {
        var res = await ensure().rpc("increment_downloads", { p_post_id: id });
        if (res.error) { /* مش حرج */ }
      },

      async myLikes(postIds) {
        if (!postIds || !postIds.length) return [];
        var user = await this.currentUser();
        if (!user) return [];
        var res = await ensure().from("likes").select("post_id").eq("user_id", user.id).in("post_id", postIds);
        if (res.error) return [];
        return (res.data || []).map(function (r) { return r.post_id; });
      },

      async toggleLike(postId, makeLiked) {
        var user = await this.currentUser();
        if (!user) { var e = new Error("لازم تسجل دخول"); e.code = "no_session"; throw e; }
        if (makeLiked) {
          var res = await ensure().from("likes").insert({ post_id: postId, user_id: user.id });
          if (res.error && res.error.code !== "23505") throw res.error;
        } else {
          var del = await ensure().from("likes").delete().eq("post_id", postId).eq("user_id", user.id);
          if (del.error) throw del.error;
        }
        var p = await ensure().from("posts").select("likes_count").eq("id", postId).maybeSingle();
        return { liked: makeLiked, count: (p.data && p.data.likes_count) || 0 };
      },

      async listComments(postId) {
        var res = await ensure().from("comments")
          .select("id,body,author_id,created_at,author:profiles!comments_author_id_fkey(username)")
          .eq("post_id", postId).order("created_at", { ascending: true });
        if (res.error) throw res.error;
        return (res.data || []).map(function (r) {
          return {
            id: r.id, body: r.body, authorId: r.author_id,
            author: r.author ? { username: r.author.username } : { username: "مستخدم" },
            createdAt: r.created_at
          };
        });
      },

      async addComment(postId, body) {
        var user = await this.currentUser();
        if (!user) { var e = new Error("لازم تسجل دخول"); e.code = "no_session"; throw e; }
        var res = await ensure().from("comments").insert({ post_id: postId, author_id: user.id, body: body }).select("id,body,author_id,created_at").single();
        if (res.error) throw res.error;
        return { id: res.data.id, body: res.data.body, authorId: res.data.author_id, author: { username: (state.profile && state.profile.username) || "أنا" }, createdAt: res.data.created_at };
      },

      async deleteComment(id) {
        var res = await ensure().from("comments").delete().eq("id", id);
        if (res.error) throw res.error;
      },

      async upload(bucket, path, file) {
        var res = await ensure().storage.from(bucket).upload(path, file, {
          cacheControl: "3600",
          upsert: false,
          // بعض المتصفحات مش بتحدد نوع .mcaddon / .mcpack
          contentType: file.type || (bucket === "mods" ? "application/zip" : "application/octet-stream")
        });
        if (res.error) throw res.error;
        return res.data.path;
      },

      publicUrl: publicUrl,

      async listProfiles() {
        var res = await ensure().from("profiles").select("id,username,role,created_at").order("created_at", { ascending: true });
        if (res.error) throw res.error;
        return (res.data || []).map(function (r) {
          return { id: r.id, username: r.username, role: r.role, createdAt: r.created_at };
        });
      },

      async setRole(userId, role) {
        var res = await ensure().rpc("set_user_role", { target_id: userId, new_role: role });
        if (res.error) throw res.error;
      },

      async stats() {
        var t = ensure();
        var out = {};
        var a = await t.from("posts").select("id", { count: "exact", head: true }).eq("status", "approved");
        var p = await t.from("posts").select("id", { count: "exact", head: true }).eq("status", "pending");
        var r = await t.from("posts").select("id", { count: "exact", head: true }).eq("status", "rejected");
        var u = await t.from("profiles").select("id", { count: "exact", head: true });
        var c = await t.from("comments").select("id", { count: "exact", head: true });
        out.approved = a.count || 0;
        out.pending = p.count || 0;
        out.rejected = r.count || 0;
        out.users = u.count || 0;
        out.comments = c.count || 0;
        out.downloads = 0;
        return out;
      }
    };
  }

  /* ======================================================================
     6) الحالة والتنقل
     ====================================================================== */

  var state = { user: null, profile: null };

  function isOwner() { return !!(state.profile && state.profile.role === "owner"); }
  function isStaff() {
    return !!(state.profile && (state.profile.role === "owner" || state.profile.role === "admin" || state.profile.role === "moderator"));
  }

  function paintAuth() {
    var inn = !!(state.user);
    $$("[data-auth='in']").forEach(function (n) { n.hidden = !inn; });
    $$("[data-auth='out']").forEach(function (n) { n.hidden = inn; });
    $$("[data-role='owner']").forEach(function (n) { n.hidden = !isOwner(); });
    $$("[data-role='staff']").forEach(function (n) { n.hidden = !isStaff(); });
    $$("[data-user-name]").forEach(function (n) {
      n.textContent = (state.profile && state.profile.username) || (state.user && state.user.email) || "";
    });
    var roleLabel = { owner: "المالك", admin: "أدمن", moderator: "مشرف", user: "عضو" };
    $$("[data-user-role]").forEach(function (n) {
      n.textContent = state.profile ? (roleLabel[state.profile.role] || "عضو") : "";
    });
  }

  function requireAuth(next) {
    if (state.user) return true;
    var back = next || (location.pathname.split("/").pop() + location.search);
    location.href = "auth.html?next=" + encodeURIComponent(back);
    return false;
  }

  function wireNav() {
    var toggle = $(".nav-toggle");
    var nav = $("#nav");
    if (toggle && nav) {
      toggle.addEventListener("click", function () {
        var open = nav.classList.toggle("is-open");
        toggle.setAttribute("aria-expanded", open ? "true" : "false");
      });
      $$("a", nav).forEach(function (a) {
        a.addEventListener("click", function () { nav.classList.remove("is-open"); toggle.setAttribute("aria-expanded", "false"); });
      });
    }
    $$("[data-logout]").forEach(function (btn) {
      btn.addEventListener("click", async function (ev) {
        ev.preventDefault();
        await api.signOut();
        toast("تم تسجيل الخروج");
        setTimeout(function () { location.href = "index.html"; }, 400);
      });
    });
    $$("[data-reload]").forEach(function (btn) {
      btn.addEventListener("click", function () { location.reload(); });
    });
    $$("[data-site-name]").forEach(function (n) { n.textContent = CFG.siteName; });
    $$("[data-site-tagline]").forEach(function (n) { n.textContent = CFG.siteTagline; });
    $$("[data-year]").forEach(function (n) { n.textContent = String(new Date().getFullYear()); });
    if (CFG.contactEmail) {
      $$("[data-contact]").forEach(function (n) { n.href = "mailto:" + CFG.contactEmail; n.hidden = false; });
    }
  }

  function demoBanner() {
    if (!DEMO) return;
    var bar = h("div", { class: "demo-bar" },
      h("span", { class: "demo-dot" }),
      h("span", {}, "وضع تجريبي: البيانات محفوظة في المتصفح بس. اربط Supabase عشان الموقع يبقى حقيقي."),
      h("a", { href: "README.md", class: "demo-link", target: "_blank", rel: "noopener" }, "طريقة الربط")
    );
    document.body.insertBefore(bar, document.body.firstChild);
  }

  /* ======================================================================
     7) بطاقة البوست (مشتركة بين الرئيسية والأدمن)
     ====================================================================== */

  function postCard(post, opts) {
    opts = opts || {};
    var img = (post.images && post.images[0]) ? safeUrl(post.images[0]) : "";
    var card = h("article", { class: "card" });
    var link = "post.html?id=" + encodeURIComponent(post.id);

    var media = h("a", { class: "card-media", href: link, "aria-label": post.title });
    if (img) {
      media.appendChild(h("img", { src: img, alt: "", loading: "lazy", decoding: "async" }));
    } else {
      media.appendChild(h("div", { class: "card-media-fallback" }, "بدون صورة"));
    }
    if (post.category) media.appendChild(h("span", { class: "badge" }, post.category.name));
    card.appendChild(media);

    var body = h("div", { class: "card-body" });
    body.appendChild(h("h3", { class: "card-title" }, h("a", { href: link }, post.title)));
    var excerpt = String(post.body || "").replace(/\s+/g, " ").slice(0, 140);
    body.appendChild(h("p", { class: "card-text" }, excerpt + (String(post.body || "").length > 140 ? "…" : "")));
    body.appendChild(h("div", { class: "card-meta" },
      h("span", { class: "meta-item" }, "بواسطة " + ((post.author && post.author.username) || "مستخدم")),
      h("span", { class: "dot" }),
      h("span", { class: "meta-item" }, relTime(post.publishedAt || post.createdAt))
    ));
    var stats = h("div", { class: "card-stats" },
      h("span", { class: "stat" }, icon("download", 14), fmtNum(post.downloads)),
      h("span", { class: "stat" }, icon("heart", 14), fmtNum(post.likes)),
      h("span", { class: "stat" }, icon("comment", 14), fmtNum(post.comments))
    );
    body.appendChild(stats);
    if (post.mod && post.mod.url) {
      body.appendChild(h("a", { class: "btn btn-primary btn-sm card-dl", href: link }, "تحميل المود"));
    }
    card.appendChild(body);
    return card;
  }

  /* ======================================================================
     8) التهيئة
     ====================================================================== */

  var api = null;

  async function boot() {
    frameBust();
    try {
      if (document.title.indexOf("Ahmed_MKCR") !== -1) {
        document.title = document.title.split("Ahmed_MKCR").join(CFG.siteName);
      }
    } catch (e) { /* ignore */ }
    wireNav();
    demoBanner();
    document.documentElement.setAttribute("data-demo", DEMO ? "1" : "0");

    api = DEMO ? window.DemoBackend(CFG, { esc: esc, safeUrl: safeUrl }) : SupabaseAdapter();

    try {
      await api.init();
      state.user = await api.currentUser();
      state.profile = state.user ? await api.profile(state.user.id) : null;
      paintAuth();
      api.onAuthChange(async function (user) {
        state.user = user;
        state.profile = user ? await api.profile(user.id) : null;
        paintAuth();
        document.dispatchEvent(new CustomEvent("auth:change"));
      });
    } catch (err) {
      console.error(err);
      toast("مشكلة في الاتصال بالخادم: " + (err.message || err), "error");
    }

    window.App.booted = true;
    document.dispatchEvent(new CustomEvent("app:ready"));
  }

  window.App = {
    booted: false,
    cfg: CFG,
    demo: DEMO,
    state: state,
    get api() { return api; },
    esc: esc,
    safeUrl: safeUrl,
    $: $,
    $$: $$,
    h: h,
    toast: toast,
    fmtNum: fmtNum,
    fmtSize: fmtSize,
    fmtDate: fmtDate,
    relTime: relTime,
    V: V,
    passwordScore: passwordScore,
    checkFile: checkFile,
    safeFileName: safeFileName,
    isOwner: isOwner,
    isStaff: isStaff,
    requireAuth: requireAuth,
    postCard: postCard,
    icon: icon,
    lock: { max: LOCK.max, minutes: LOCK.minutes, left: lockedLeft, fail: noteFail, clear: clearFails },
    paintAuth: paintAuth
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
