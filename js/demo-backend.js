/* ==========================================================================
   Ahmed_MKCR — الوضع التجريبي (Demo backend)
   بيحاكي نفس واجهة Supabase بالظبط، لكن البيانات بتتخزن في localStorage
   على جهازك بس. الغرض: تشوف الموقع شغال وتجربه قبل ما تعمل Supabase.
   ⚠️ الوضع ده مش آمن للناس الحقيقية: أي حد يقدر يعدّل localStorage بتاعه.
      للنشر الحقيقي لازم تربط Supabase (شوف README).
   ========================================================================== */

window.DemoBackend = function (CFG, H) {
  "use strict";

  var KEY = "ahmed_mkcr_demo_v3";
  var listeners = [];
  var db = null;

  var DEMO_ACCOUNTS = {
    owner: { email: "owner@demo.local", password: "Owner1234!" },
    user: { email: "sara@demo.local", password: "Sara1234!" }
  };

  /* ---------- helpers ---------- */
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function uid(prefix) {
    return (prefix || "id") + "-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }
  function hash(s) {
    var h = 5381, i;
    for (i = 0; i < s.length; i++) { h = ((h << 5) + h + s.charCodeAt(i)) | 0; }
    return "demo$" + (h >>> 0).toString(16);
  }
  function nowIso(offsetDays) {
    var d = new Date();
    if (offsetDays) d.setDate(d.getDate() - offsetDays);
    return d.toISOString();
  }
  function read() {
    if (db) return db;
    try {
      var raw = localStorage.getItem(KEY);
      if (raw) { db = JSON.parse(raw); }
    } catch (e) { db = null; }
    if (!db || !db.posts) { db = seed(); write(); }
    return db;
  }
  function write() {
    try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) { /* الحجم كبير */ }
  }
  function session() {
    try { return JSON.parse(localStorage.getItem(KEY + "_session") || "null"); } catch (e) { return null; }
  }
  function setSession(s) {
    try {
      if (s) localStorage.setItem(KEY + "_session", JSON.stringify(s));
      else localStorage.removeItem(KEY + "_session");
    } catch (e) { /* ignore */ }
  }

  /* ---------- seed ---------- */
  function seed() {
    var cats = [
      { id: "c-builds", name: "بنايات", slug: "builds" },
      { id: "c-adventure", name: "مغامرات", slug: "adventure" },
      { id: "c-tools", name: "أدوات", slug: "tools" },
      { id: "c-packs", name: "باقات مودات", slug: "modpacks" }
    ];
    var users = [
      { id: "u-owner", email: DEMO_ACCOUNTS.owner.email, pass: hash(DEMO_ACCOUNTS.owner.password), username: "Ahmed_MKCR", role: "owner", created_at: nowIso(120) },
      { id: "u-sara", email: DEMO_ACCOUNTS.user.email, pass: hash(DEMO_ACCOUNTS.user.password), username: "Sara", role: "user", created_at: nowIso(40) },
      { id: "u-omar", email: "omar@demo.local", pass: hash("Omar1234!"), username: "Omar_MC", role: "user", created_at: nowIso(22) }
    ];
    var body1 = "قلعة كاملة جاهزة للعالم بتاعك: سور خارجي، أربع أبراج، بوابة رئيسية، وفناء داخلي فيه بيت ومخزن.\n\nالبناء كله مبني بلوك بلوك من غير أوامر، وممكن تستخدمه في سيرفرك أو تفتحه كعالم لوحدك.\n\nالملف جاهز للتحميل، فك الضغط وحطّه في مجلد worlds أو اتبع الشرح المرفق.";
    var body2 = "مود Skyblock Pro بيخليك تبدأ من جزيرة صغيرة في السما، ومعاك شجرة واحدة وصندوق فيه الأساسيات.\n\nفيه مهام يومية، ومتجر داخل اللعبة، ونظام جزر إضافية تفتحها لما تخلص المهام.";
    var body3 = "أسلحة ومعدات جديدة للنيثر: سيف النيثرايت المطوّر، وقوس ناري، ودروع مقاومة للحرارة.\n\nكل الأسلحة متوازنة مع اللعبة الأصلية ومش بتكسر الـ PvP.";
    var body4 = "مود Better Farming بيخلي الزراعة أسرع وأسهل: ري تلقائي، وحصاد بضغطة، ونباتات جديدة.\n\nمناسب للسيرفرات الاقتصادية.";
    var body5 = "باقة PvP للكريستال: تحسين الأداء، مؤشرات صحية، وتنظيم الإنفنتوري للقتال السريع.\n\nالباقة بتشتغل على 1.20 و1.21.";
    var body6 = "قرية ثلجية كاملة ببيوت وطرق وإضاءة، جاهزة للبناء في عالمك.\n\nمناسبة للعوالم السيرفرية أو الخرايط.";
    var posts = [
      mkPost("p1", "قلعة Medieval Kingdom كاملة", body1, "c-builds", "u-owner", "approved", 1, 1284, 3, 14, 342, 6),
      mkPost("p2", "مود Skyblock Pro — ابدأ من جزيرة صغيرة", body2, "c-packs", "u-owner", "approved", 2, 986, 2, 9, 271, 4),
      mkPost("p3", "مود Nether Weapons — أسلحة النيثر", body3, "c-adventure", "u-sara", "approved", 3, 743, 1, 6, 188, 3),
      mkPost("p4", "مود Better Farming — زراعة أسرع", body4, "c-tools", "u-omar", "approved", 4, 512, 0, 4, 96, 2),
      mkPost("p5", "باقة Crystal PvP Pack", body5, "c-packs", "u-sara", "approved", 5, 421, 0, 3, 87, 2),
      mkPost("p6", "قرية Winter Village الثلجية", body6, "c-builds", "u-owner", "approved", 6, 388, 0, 2, 61, 1),
      mkPost("p7", "مود Dungeon Finder — دنجن تلقائي", "مود بيولّد دنجن عشوائي كل ما تدخل بوابة، بمكافآت على حسب الصعوبة.\n\nمحتاج تجربة على سيرفر قبل النشر.", "c-adventure", "u-omar", "pending", 0, 0, 0, 0, 0, 0),
      mkPost("p8", "مود Mob Radar — رادار للوحوش", "رادار صغير في الشاشة بيوريك الوحوش القريبة والمسافة.\n\nلسه محتاج مراجعة.", "c-tools", "u-sara", "pending", 0, 0, 0, 0, 0, 0)
    ];
    var comments = [
      { id: "cm1", post_id: "p1", author_id: "u-sara", body: "القلعة تحفة! شغالة تمام على 1.21", created_at: nowIso(2) },
      { id: "cm2", post_id: "p1", author_id: "u-omar", body: "فيها مشكلة صغيرة في البوابة، ممكن تظبطها؟", created_at: nowIso(1) },
      { id: "cm3", post_id: "p2", author_id: "u-omar", body: "أحسن مود سكاي بلوك جربته", created_at: nowIso(1) }
    ];
    return { categories: cats, users: users, posts: posts, comments: comments, likes: [], seq: 9 };
  }

  function mkPost(id, title, body, cat, author, status, daysAgo, downloads, likes, comments, views, imgIdx) {
    var file = "assets/demo/demo-mod.zip";
    return {
      id: id,
      title: title,
      body: body,
      category_id: cat,
      author_id: author,
      status: status,
      images: ["assets/demo/cover" + (imgIdx || 1) + ".svg"],
      video_path: "",
      mod_path: file,
      mod_name: "mod-" + id + ".zip",
      mod_size: 1048576 + imgIdx * 240000,
      downloads: downloads || 0,
      likes_count: likes || 0,
      comments_count: comments || 0,
      created_at: nowIso(daysAgo || 1),
      published_at: status === "approved" ? nowIso(daysAgo || 1) : null,
      review_note: ""
    };
  }

  /* ---------- mapping ---------- */
  function userById(id) {
    var u = read().users.filter(function (x) { return x.id === id; })[0];
    return u ? { id: u.id, username: u.username, role: u.role } : { id: id, username: "مستخدم", role: "user" };
  }
  function catById(id) {
    var c = read().categories.filter(function (x) { return x.id === id; })[0];
    return c ? { id: c.id, name: c.name, slug: c.slug } : null;
  }
  function mapPost(p) {
    return {
      id: p.id,
      title: p.title,
      body: p.body,
      categoryId: p.category_id,
      category: catById(p.category_id),
      authorId: p.author_id,
      author: userById(p.author_id),
      status: p.status,
      images: (p.images || []).slice(),
      video: p.video_path || "",
      mod: { path: p.mod_path || "", name: p.mod_name || "", size: p.mod_size || 0, url: p.mod_path || "" },
      downloads: p.downloads || 0,
      likes: p.likes_count || 0,
      comments: p.comments_count || 0,
      createdAt: p.created_at,
      publishedAt: p.published_at,
      reviewNote: p.review_note || ""
    };
  }

  /* ---------- auth ---------- */
  async function init() { read(); await sleep(60); }

  async function currentUser() {
    var s = session();
    if (!s) return null;
    var u = read().users.filter(function (x) { return x.id === s.userId; })[0];
    return u ? { id: u.id, email: u.email } : null;
  }

  function onAuthChange(cb) { listeners.push(cb); }

  async function signIn(email, password) {
    await sleep(220);
    var e = String(email || "").trim().toLowerCase();
    var u = read().users.filter(function (x) { return x.email === e; })[0];
    if (!u || u.pass !== hash(String(password || ""))) {
      var err = new Error("بيانات الدخول غلط");
      err.code = "invalid_credentials";
      throw err;
    }
    setSession({ userId: u.id });
    listeners.forEach(function (cb) { cb({ id: u.id, email: u.email }); });
    return { id: u.id, email: u.email };
  }

  async function signUp(email, password, username) {
    await sleep(260);
    var e = String(email || "").trim().toLowerCase();
    if (read().users.some(function (x) { return x.email === e; })) {
      var err = new Error("الإيميل ده مسجل قبل كده");
      err.code = "email_exists";
      throw err;
    }
    var u = { id: uid("u"), email: e, pass: hash(String(password)), username: username, role: "user", created_at: new Date().toISOString() };
    read().users.push(u);
    write();
    setSession({ userId: u.id });
    listeners.forEach(function (cb) { cb({ id: u.id, email: u.email }); });
    return { id: u.id, email: u.email, needsConfirm: false };
  }

  async function signOut() {
    setSession(null);
    await sleep(80);
    listeners.forEach(function (cb) { cb(null); });
  }

  async function profile(id) {
    if (!id) return null;
    var u = read().users.filter(function (x) { return x.id === id; })[0];
    if (!u) return null;
    return { id: u.id, username: u.username, role: u.role, createdAt: u.created_at };
  }

  /* ---------- categories ---------- */
  async function listCategories() {
    await sleep(80);
    return read().categories.map(function (c) {
      return { id: c.id, name: c.name, slug: c.slug };
    });
  }
  async function createCategory(name) {
    await sleep(120);
    var d = read();
    var slug = String(name).trim().toLowerCase().replace(/\s+/g, "-");
    var c = { id: uid("c"), name: String(name).trim(), slug: slug };
    d.categories.push(c);
    write();
    return c;
  }
  async function deleteCategory(id) {
    await sleep(120);
    var d = read();
    d.categories = d.categories.filter(function (c) { return c.id !== id; });
    d.posts.forEach(function (p) { if (p.category_id === id) p.category_id = null; });
    write();
  }

  /* ---------- posts ---------- */
  async function listPosts(opts) {
    opts = opts || {};
    await sleep(160);
    var d = read();
    var rows = d.posts.filter(function (p) {
      if (opts.status && p.status !== opts.status) return false;
      if (opts.authorId && p.author_id !== opts.authorId) return false;
      if (opts.categoryId && p.category_id !== opts.categoryId) return false;
      if (opts.search) {
        var s = opts.search.toLowerCase();
        if ((p.title + " " + p.body).toLowerCase().indexOf(s) === -1) return false;
      }
      return true;
    });
    rows.sort(function (a, b) {
      return new Date(b.published_at || b.created_at) - new Date(a.published_at || a.created_at);
    });
    var limit = opts.limit || CFG.pageSize;
    var page = opts.page || 0;
    var total = rows.length;
    return {
      items: rows.slice(page * limit, page * limit + limit).map(mapPost),
      total: total,
      page: page,
      hasMore: (page + 1) * limit < total
    };
  }

  async function getPost(id) {
    await sleep(140);
    var p = read().posts.filter(function (x) { return x.id === id; })[0];
    return p ? mapPost(p) : null;
  }

  async function createPost(payload) {
    await sleep(240);
    var u = await currentUser();
    if (!u) { var e = new Error("لازم تسجل دخول"); e.code = "no_session"; throw e; }
    var d = read();
    var p = {
      id: uid("p"),
      title: payload.title,
      body: payload.body,
      category_id: payload.categoryId || null,
      author_id: u.id,
      status: payload.status === "approved" ? "approved" : "pending",
      images: payload.images || [],
      video_path: payload.video || "",
      mod_path: payload.mod ? payload.mod.path : "",
      mod_name: payload.mod ? payload.mod.name : "",
      mod_size: payload.mod ? payload.mod.size : 0,
      downloads: 0, likes_count: 0, comments_count: 0,
      created_at: new Date().toISOString(),
      published_at: payload.status === "approved" ? new Date().toISOString() : null,
      review_note: ""
    };
    d.posts.unshift(p);
    write();
    return mapPost(p);
  }

  async function updatePost(id, patch) {
    await sleep(160);
    var d = read();
    var p = d.posts.filter(function (x) { return x.id === id; })[0];
    if (!p) throw new Error("البوست مش موجود");
    if (patch.title != null) p.title = patch.title;
    if (patch.body != null) p.body = patch.body;
    if (patch.categoryId != null) p.category_id = patch.categoryId;
    if (patch.reviewNote != null) p.review_note = patch.reviewNote;
    if (patch.status && patch.status !== p.status) {
      p.status = patch.status;
      p.published_at = patch.status === "approved" ? new Date().toISOString() : null;
    }
    write();
    return mapPost(p);
  }

  async function setStatus(id, status, note) {
    return updatePost(id, { status: status, reviewNote: note || "" });
  }

  async function deletePost(id) {
    await sleep(180);
    var d = read();
    d.posts = d.posts.filter(function (p) { return p.id !== id; });
    d.comments = d.comments.filter(function (c) { return c.post_id !== id; });
    write();
  }

  async function incrementDownloads(id) {
    var d = read();
    var p = d.posts.filter(function (x) { return x.id === id; })[0];
    if (p) { p.downloads = (p.downloads || 0) + 1; write(); }
  }

  /* ---------- likes ---------- */
  async function myLikes(postIds) {
    var u = await currentUser();
    if (!u) return [];
    var d = read();
    return d.likes.filter(function (l) { return l.user_id === u.id && postIds.indexOf(l.post_id) !== -1; })
      .map(function (l) { return l.post_id; });
  }
  async function toggleLike(postId, makeLiked) {
    var u = await currentUser();
    if (!u) { var e = new Error("لازم تسجل دخول"); e.code = "no_session"; throw e; }
    await sleep(120);
    var d = read();
    var p = d.posts.filter(function (x) { return x.id === postId; })[0];
    if (!p) throw new Error("البوست مش موجود");
    var has = d.likes.some(function (l) { return l.post_id === postId && l.user_id === u.id; });
    if (makeLiked && !has) { d.likes.push({ post_id: postId, user_id: u.id }); p.likes_count = (p.likes_count || 0) + 1; }
    if (!makeLiked && has) { d.likes = d.likes.filter(function (l) { return !(l.post_id === postId && l.user_id === u.id); }); p.likes_count = Math.max(0, (p.likes_count || 0) - 1); }
    write();
    return { liked: makeLiked, count: p.likes_count };
  }

  /* ---------- comments ---------- */
  async function listComments(postId) {
    await sleep(120);
    return read().comments.filter(function (c) { return c.post_id === postId; })
      .sort(function (a, b) { return new Date(a.created_at) - new Date(b.created_at); })
      .map(function (c) {
        return { id: c.id, body: c.body, authorId: c.author_id, author: userById(c.author_id), createdAt: c.created_at };
      });
  }
  async function addComment(postId, body) {
    var u = await currentUser();
    if (!u) { var e = new Error("لازم تسجل دخول"); e.code = "no_session"; throw e; }
    await sleep(140);
    var d = read();
    var c = { id: uid("cm"), post_id: postId, author_id: u.id, body: body, created_at: new Date().toISOString() };
    d.comments.push(c);
    var p = d.posts.filter(function (x) { return x.id === postId; })[0];
    if (p) p.comments_count = (p.comments_count || 0) + 1;
    write();
    return { id: c.id, body: c.body, authorId: u.id, author: userById(u.id), createdAt: c.created_at };
  }
  async function deleteComment(id) {
    await sleep(100);
    var d = read();
    var c = d.comments.filter(function (x) { return x.id === id; })[0];
    d.comments = d.comments.filter(function (x) { return x.id !== id; });
    if (c) {
      var p = d.posts.filter(function (x) { return x.id === c.post_id; })[0];
      if (p) p.comments_count = Math.max(0, (p.comments_count || 0) - 1);
    }
    write();
  }

  /* ---------- uploads (محلي: data URL / object URL) ---------- */
  async function upload(bucket, path, file) {
    await sleep(300);
    if (file.type && file.type.indexOf("image/") === 0 && file.size < 1200000) {
      return await new Promise(function (resolve, reject) {
        var fr = new FileReader();
        fr.onload = function () { resolve(String(fr.result)); };
        fr.onerror = function () { reject(new Error("فشل قراءة الملف")); };
        fr.readAsDataURL(file);
      });
    }
    return URL.createObjectURL(file);
  }

  function publicUrl(bucket, path) { return path || ""; }

  /* ---------- users & roles ---------- */
  async function listProfiles() {
    await sleep(120);
    return read().users.map(function (u) {
      return { id: u.id, username: u.username, role: u.role, createdAt: u.created_at };
    });
  }
  async function setRole(userId, role) {
    await sleep(120);
    var d = read();
    var u = d.users.filter(function (x) { return x.id === userId; })[0];
    if (!u) throw new Error("المستخدم مش موجود");
    u.role = role;
    write();
  }

  async function stats() {
    await sleep(120);
    var d = read();
    return {
      approved: d.posts.filter(function (p) { return p.status === "approved"; }).length,
      pending: d.posts.filter(function (p) { return p.status === "pending"; }).length,
      rejected: d.posts.filter(function (p) { return p.status === "rejected"; }).length,
      users: d.users.length,
      comments: d.comments.length,
      downloads: d.posts.reduce(function (a, p) { return a + (p.downloads || 0); }, 0)
    };
  }

  return {
    isDemo: true,
    demoAccounts: DEMO_ACCOUNTS,
    init: init,
    currentUser: currentUser,
    onAuthChange: onAuthChange,
    signIn: signIn,
    signUp: signUp,
    signOut: signOut,
    profile: profile,
    listCategories: listCategories,
    createCategory: createCategory,
    deleteCategory: deleteCategory,
    listPosts: listPosts,
    getPost: getPost,
    createPost: createPost,
    updatePost: updatePost,
    setStatus: setStatus,
    deletePost: deletePost,
    incrementDownloads: incrementDownloads,
    myLikes: myLikes,
    toggleLike: toggleLike,
    listComments: listComments,
    addComment: addComment,
    deleteComment: deleteComment,
    upload: upload,
    publicUrl: publicUrl,
    listProfiles: listProfiles,
    setRole: setRole,
    stats: stats,
    resetDemo: function () { db = seed(); write(); setSession(null); }
  };
};
