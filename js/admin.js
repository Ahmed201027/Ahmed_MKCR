/* Ahmed_MKCR — admin.js : لوحة تحكم المالك (مراجعة، نشر، تعديل، أقسام، مستخدمين) */
(function () {
  "use strict";

  var App, $, $$, h;
  var data = { pending: [], posts: [], categories: [], users: [], stats: null };

  if (window.App && window.App.booted) { init(); } else { document.addEventListener("app:ready", init); }

  async function init() {
    App = window.App;
    $ = App.$; $$ = App.$$; h = App.h;

    var loading = $("#adminLoading");
    var gate = $("#adminGate");
    var panel = $("#adminPanel");

    if (!App.state.user) {
      loading.hidden = true;
      gate.hidden = false;
      $("#gateTitle").textContent = "لازم تسجل دخول";
      $("#gateText").textContent = "لوحة التحكم للمالك بس. سجّل دخول بحسابك الأول.";
      $("#gateLogin").hidden = false;
      return;
    }

    if (!App.isOwner()) {
      loading.hidden = true;
      gate.hidden = false;
      $("#gateTitle").textContent = "لوحة التحكم للمالك بس";
      $("#gateText").textContent = "الحساب ده مش حساب المالك، فمفيش صلاحية للدخول.";
      $("#gateLogin").hidden = true;
      return;
    }

    loading.hidden = true;
    panel.hidden = false;

    wireTabs();
    wireModal();
    $("#refreshBtn").addEventListener("click", function () { refresh(true); });
    $("#catForm").addEventListener("submit", onAddCategory);

    await refresh(false);
  }

  /* ---------- تابات ---------- */
  function wireTabs() {
    $$(".admin-tabs .tab").forEach(function (tab) {
      tab.addEventListener("click", function () {
        var name = tab.getAttribute("data-tab");
        $$(".admin-tabs .tab").forEach(function (t) { t.classList.toggle("is-active", t === tab); });
        $$(".admin-panel").forEach(function (p) { p.hidden = p.getAttribute("data-panel") !== name; });
      });
    });
  }

  /* ---------- مودال ---------- */
  function openModal(title, content, actions) {
    $("#modalTitle").textContent = title;
    var body = $("#modalBody");
    body.textContent = "";
    body.appendChild(content);
    var foot = $("#modalFoot");
    foot.textContent = "";
    (actions || []).forEach(function (a) {
      foot.appendChild(h("button", {
        class: "btn " + (a.class || "btn-ghost"),
        type: "button",
        onclick: a.onClick
      }, a.label));
    });
    $("#modal").hidden = false;
  }
  function closeModal() { $("#modal").hidden = true; }
  function wireModal() {
    $$("[data-close-modal]").forEach(function (el) { el.addEventListener("click", closeModal); });
    document.addEventListener("keydown", function (ev) { if (ev.key === "Escape") closeModal(); });
  }

  /* ---------- تحميل البيانات ---------- */
  async function refresh(showToast) {
    try {
      var results = await Promise.all([
        App.api.stats(),
        App.api.listPosts({ status: "pending", limit: 100 }),
        App.api.listPosts({ limit: 100 }),
        App.api.listCategories(),
        App.api.listProfiles()
      ]);
      data.stats = results[0];
      data.pending = results[1].items;
      data.posts = results[2].items;
      data.categories = results[3];
      data.users = results[4];
      renderStats();
      renderPending();
      renderPosts();
      renderCategories();
      renderUsers();
      if (showToast) App.toast("تم التحديث", "ok");
    } catch (err) {
      console.error(err);
      App.toast(err.message || "مش قادر أجيب البيانات", "error");
    }
  }

  function renderStats() {
    var s = data.stats || {};
    var box = $("#statGrid");
    box.textContent = "";
    [
      { label: "منشور", value: s.approved || 0 },
      { label: "بانتظار المراجعة", value: s.pending || 0, warn: true },
      { label: "مرفوض", value: s.rejected || 0 },
      { label: "أعضاء", value: s.users || 0 },
      { label: "تعليقات", value: s.comments || 0 }
    ].forEach(function (item) {
      box.appendChild(h("div", { class: "stat-card" + (item.warn ? " is-warn" : "") },
        h("strong", {}, App.fmtNum(item.value)),
        h("span", {}, item.label)
      ));
    });
    $("#pendingCount").textContent = String(data.pending.length);
  }

  /* ---------- بانتظار المراجعة ---------- */
  function renderPending() {
    var list = $("#pendingList");
    list.textContent = "";
    $("#pendingEmpty").hidden = data.pending.length > 0;

    data.pending.forEach(function (post) {
      var item = h("div", { class: "pending-item" });
      var img = App.safeUrl(post.images && post.images[0]);
      item.appendChild(img
        ? h("img", { class: "pending-thumb", src: img, alt: "" })
        : h("div", { class: "pending-thumb" }));

      var main = h("div", { class: "pending-main" });
      main.appendChild(h("h3", {}, post.title));
      main.appendChild(h("div", { class: "pending-meta" },
        h("span", {}, "بواسطة " + ((post.author && post.author.username) || "مستخدم")),
        h("span", { class: "dot" }),
        h("span", {}, App.relTime(post.createdAt)),
        post.category ? h("span", { class: "badge badge-soft" }, post.category.name) : null
      ));
      main.appendChild(h("p", {}, String(post.body || "").replace(/\s+/g, " ").slice(0, 160) + "…"));
      item.appendChild(main);

      var actions = h("div", { class: "pending-actions" });
      actions.appendChild(h("button", {
        class: "btn btn-primary btn-sm", type: "button",
        onclick: function () { approve(post); }
      }, "موافقة ونشر"));
      actions.appendChild(h("button", {
        class: "btn btn-ghost btn-sm", type: "button",
        onclick: function () { preview(post); }
      }, "معاينة"));
      actions.appendChild(h("button", {
        class: "btn btn-danger btn-sm", type: "button",
        onclick: function () { reject(post); }
      }, "رفض"));
      item.appendChild(actions);

      list.appendChild(item);
    });
  }

  function preview(post) {
    var wrap = h("div");
    (post.images || []).forEach(function (src) {
      var url = App.safeUrl(src);
      if (url) wrap.appendChild(h("img", { src: url, alt: "" }));
    });
    wrap.appendChild(h("h4", {}, post.title));
    wrap.appendChild(h("p", { class: "muted" }, "بواسطة " + ((post.author && post.author.username) || "مستخدم") + " • " + App.relTime(post.createdAt)));
    var body = h("p", {});
    body.style.whiteSpace = "pre-wrap";
    body.textContent = post.body;
    wrap.appendChild(body);
    if (post.mod && post.mod.name) {
      wrap.appendChild(h("p", { class: "muted" }, "الملف: " + post.mod.name + " (" + App.fmtSize(post.mod.size) + ")"));
    }
    openModal("معاينة البوست", wrap, [
      { label: "إغلاق", class: "btn-ghost", onClick: closeModal },
      { label: "موافقة ونشر", class: "btn-primary", onClick: function () { closeModal(); approve(post); } }
    ]);
  }

  async function approve(post) {
    try {
      await App.api.setStatus(post.id, "approved", "");
      App.toast("تم النشر: " + post.title, "ok");
      await refresh(false);
    } catch (err) {
      App.toast(err.message || "مش قادر أنشر البوست", "error");
    }
  }

  async function reject(post) {
    var note = window.prompt("سبب الرفض (اختياري، هيظهر لصاحب البوست):", "");
    if (note === null) return;
    try {
      await App.api.setStatus(post.id, "rejected", note.slice(0, 300));
      App.toast("تم الرفض", "ok");
      await refresh(false);
    } catch (err) {
      App.toast(err.message || "مش قادر أرفض البوست", "error");
    }
  }

  /* ---------- كل البوستات ---------- */
  function statusTag(status) {
    var map = { approved: "منشور", pending: "بانتظار المراجعة", rejected: "مرفوض" };
    return h("span", { class: "status-tag status-" + status }, map[status] || status);
  }

  function renderPosts() {
    var body = $("#postsBody");
    body.textContent = "";
    $("#postsEmpty").hidden = data.posts.length > 0;

    data.posts.forEach(function (post) {
      var tr = h("tr");
      tr.appendChild(h("td", { class: "cell-title" },
        h("a", { href: "post.html?id=" + encodeURIComponent(post.id), target: "_blank", rel: "noopener" }, post.title)
      ));
      tr.appendChild(h("td", {}, post.category ? post.category.name : "—"));
      tr.appendChild(h("td", {}, (post.author && post.author.username) || "مستخدم"));
      tr.appendChild(h("td", {}, statusTag(post.status)));
      tr.appendChild(h("td", {}, App.fmtDate(post.createdAt)));

      var acts = h("div", { class: "table-actions" });
      if (post.status !== "approved") {
        acts.appendChild(h("button", { class: "btn btn-primary", type: "button", onclick: function () { approve(post); } }, "نشر"));
      } else {
        acts.appendChild(h("button", {
          class: "btn btn-ghost", type: "button",
          onclick: async function () {
            if (!confirm("تخفي البوست من الموقع؟ (هيرجع بانتظار المراجعة)")) return;
            try { await App.api.setStatus(post.id, "pending", ""); await refresh(false); }
            catch (e) { App.toast(e.message || "فشل", "error"); }
          }
        }, "إخفاء"));
      }
      acts.appendChild(h("button", { class: "btn btn-ghost", type: "button", onclick: function () { editPost(post); } }, "تعديل"));
      acts.appendChild(h("button", {
        class: "btn btn-danger", type: "button",
        onclick: function () { removePost(post); }
      }, "حذف"));
      tr.appendChild(h("td", {}, acts));
      body.appendChild(tr);
    });
  }

  function editPost(post) {
    var form = h("div");
    var titleInput = h("input", { type: "text", maxlength: "120", value: post.title });
    var bodyInput = h("textarea", { rows: "10", maxlength: "8000" });
    bodyInput.value = post.body || "";
    var catSel = h("select");
    catSel.appendChild(h("option", { value: "" }, "بدون قسم"));
    data.categories.forEach(function (c) {
      var opt = h("option", { value: c.id }, c.name);
      if (post.categoryId === c.id) opt.selected = true;
      catSel.appendChild(opt);
    });

    form.appendChild(h("div", { class: "field" }, h("label", {}, "العنوان"), titleInput));
    form.appendChild(h("div", { class: "field" }, h("label", {}, "القسم"), catSel));
    form.appendChild(h("div", { class: "field" }, h("label", {}, "الشرح"), bodyInput));

    openModal("تعديل البوست", form, [
      { label: "إلغاء", class: "btn-ghost", onClick: closeModal },
      {
        label: "حفظ", class: "btn-primary", onClick: async function () {
          var title = titleInput.value.trim();
          var text = bodyInput.value.trim();
          if (!App.V.title(title) || !App.V.body(text)) {
            App.toast("العنوان أو الشرح مش مطابق للشروط", "error");
            return;
          }
          try {
            await App.api.updatePost(post.id, { title: title, body: text, categoryId: catSel.value || null });
            closeModal();
            App.toast("تم الحفظ", "ok");
            await refresh(false);
          } catch (err) { App.toast(err.message || "فشل الحفظ", "error"); }
        }
      }
    ]);
  }

  async function removePost(post) {
    if (!confirm("تحذف \"" + post.title + "\" نهائيًا؟ الخطوة دي مش بترجع.")) return;
    try {
      await App.api.deletePost(post.id);
      App.toast("تم الحذف", "ok");
      await refresh(false);
    } catch (err) {
      App.toast(err.message || "مش قادر أحذف البوست", "error");
    }
  }

  /* ---------- الأقسام ---------- */
  function renderCategories() {
    var list = $("#catList");
    list.textContent = "";
    if (!data.categories.length) {
      list.appendChild(h("p", { class: "muted" }, "مفيش أقسام لسه. ضيف قسم من فوق."));
      return;
    }
    data.categories.forEach(function (cat) {
      var item = h("div", { class: "cat-item" }, h("span", {}, cat.name));
      var del = h("button", { class: "icon-btn", type: "button", "aria-label": "حذف القسم" }, "✕");
      del.addEventListener("click", async function () {
        if (!confirm("تحذف قسم \"" + cat.name + "\"؟ البوستات هتفضل من غير قسم.")) return;
        try { await App.api.deleteCategory(cat.id); await refresh(false); }
        catch (e) { App.toast(e.message || "فشل الحذف", "error"); }
      });
      item.appendChild(del);
      list.appendChild(item);
    });
  }

  async function onAddCategory(ev) {
    ev.preventDefault();
    var name = $("#catName").value.trim();
    if (name.length < 2) { App.toast("اسم القسم قصير", "error"); return; }
    try {
      await App.api.createCategory(name);
      $("#catName").value = "";
      App.toast("تم إضافة القسم", "ok");
      await refresh(false);
    } catch (err) {
      App.toast(err.message || "مش قادر أضيف القسم", "error");
    }
  }

  /* ---------- المستخدمين ---------- */
  function renderUsers() {
    var body = $("#usersBody");
    body.textContent = "";
    var labels = { owner: "المالك", admin: "أدمن", moderator: "مشرف", user: "عضو" };
    data.users.forEach(function (u) {
      var tr = h("tr");
      tr.appendChild(h("td", { class: "cell-title" }, u.username || "—"));
      var sel = h("select");
      ["user", "moderator", "admin", "owner"].forEach(function (role) {
        var opt = h("option", { value: role }, labels[role]);
        if (u.role === role) opt.selected = true;
        sel.appendChild(opt);
      });
      sel.disabled = u.role === "owner" || u.id === App.state.user.id;
      sel.addEventListener("change", async function () {
        if (!confirm("تغيير رتبة " + u.username + " لـ " + labels[sel.value] + "؟")) { sel.value = u.role; return; }
        try {
          await App.api.setRole(u.id, sel.value);
          App.toast("تم تغيير الرتبة", "ok");
          await refresh(false);
        } catch (err) {
          App.toast(err.message || "مش قادر أغير الرتبة", "error");
          sel.value = u.role;
        }
      });
      tr.appendChild(h("td", {}, sel));
      tr.appendChild(h("td", {}, App.fmtDate(u.createdAt)));
      body.appendChild(tr);
    });
  }
})();
