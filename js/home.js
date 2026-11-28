/* Ahmed_MKCR — home.js : الصفحة الرئيسية (بحث + أقسام + كروت) */
(function () {
  "use strict";

  var view = { q: "", categoryId: "", page: 0, loading: false, hasMore: true, items: [] };

  function param(name) {
    try { return new URLSearchParams(location.search).get(name) || ""; } catch (e) { return ""; }
  }

  if (window.App && window.App.booted) { init(); } else { document.addEventListener("app:ready", init); }

  async function init() {
    var App = window.App;
    var $ = App.$, $$ = App.$$, h = App.h;
    var grid = $("#postsGrid");
    var emptyBox = $("#postsEmpty");
    var loadMoreBtn = $("#loadMore");
    var countEl = $("#postsCount");
    var titleEl = $("#postsTitle");
    var chips = $("#categoryChips");

    view.q = param("q").slice(0, 80);
    view.categoryId = param("cat");
    $("#searchInput").value = view.q;

    /* ---------- الأقسام ---------- */
    var categories = [];
    try {
      categories = await App.api.listCategories();
    } catch (e) {
      App.toast("مش قادر أجيب الأقسام", "error");
    }

    function chip(label, id, count) {
      var btn = h("button", { class: "chip" + ((view.categoryId || "") === id ? " is-active" : ""), type: "button" }, label);
      if (count != null) btn.appendChild(h("span", { class: "chip-count" }, String(count)));
      btn.addEventListener("click", function () {
        view.categoryId = id;
        $$(".chip", chips).forEach(function (c) { c.classList.remove("is-active"); });
        btn.classList.add("is-active");
        view.page = 0;
        view.items = [];
        grid.textContent = "";
        load();
        syncUrl();
      });
      return btn;
    }

    chips.appendChild(chip("الكل", ""));
    categories.forEach(function (c) { chips.appendChild(chip(c.name, c.id)); });

    /* ---------- الإحصائيات ---------- */
    (async function stats() {
      try {
        var s = await App.api.stats();
        $("#statPosts").textContent = App.fmtNum(s.approved);
        $("#statComments").textContent = App.fmtNum(s.comments);
        $("#statUsers").textContent = App.fmtNum(s.users);
      } catch (e) { /* مش حرج */ }
    })();

    /* ---------- البحث ---------- */
    $("#searchForm").addEventListener("submit", function (ev) {
      ev.preventDefault();
      var q = $("#searchInput").value.trim().slice(0, 80);
      view.q = q;
      view.page = 0;
      view.items = [];
      grid.textContent = "";
      load();
      syncUrl();
    });

    $("#resetFilters").addEventListener("click", function () {
      view.q = "";
      view.categoryId = "";
      view.page = 0;
      view.items = [];
      $("#searchInput").value = "";
      $$(".chip", chips).forEach(function (c, i) { c.classList.toggle("is-active", i === 0); });
      grid.textContent = "";
      load();
      syncUrl();
    });

    loadMoreBtn.addEventListener("click", function () { load(); });

    function syncUrl() {
      var p = new URLSearchParams();
      if (view.q) p.set("q", view.q);
      if (view.categoryId) p.set("cat", view.categoryId);
      var qs = p.toString();
      try { history.replaceState(null, "", location.pathname + (qs ? "?" + qs : "")); } catch (e) { /* ignore */ }
    }

    /* ---------- تحميل البوستات ---------- */
    async function load() {
      if (view.loading) return;
      view.loading = true;
      loadMoreBtn.disabled = true;
      loadMoreBtn.textContent = "بيحمّل…";
      try {
        var res = await App.api.listPosts({
          status: "approved",
          search: view.q,
          categoryId: view.categoryId,
          page: view.page,
          limit: App.cfg.pageSize
        });
        res.items.forEach(function (post) {
          view.items.push(post);
          grid.appendChild(App.postCard(post));
        });
        view.hasMore = res.hasMore;
        loadMoreBtn.hidden = !view.hasMore;
        countEl.textContent = res.total ? res.total + " مود" : "";
        titleEl.textContent = view.q ? "نتايج البحث: " + view.q : (view.categoryId ? "مودات القسم" : "أحدث المودات");
        emptyBox.hidden = view.items.length > 0;
        view.page += 1;
      } catch (err) {
        console.error(err);
        App.toast("حصلت مشكلة في تحميل المودات", "error");
        emptyBox.hidden = view.items.length > 0;
      } finally {
        view.loading = false;
        loadMoreBtn.disabled = false;
        loadMoreBtn.textContent = "تحميل المزيد";
      }
    }

    await load();

    /* ---------- إعلان (اختياري) ---------- */
    if (App.cfg.ads && App.cfg.ads.enabled && App.cfg.ads.image) {
      var slot = $("#adSlot");
      var img = App.h("img", { src: App.safeUrl(App.cfg.ads.image), alt: App.cfg.ads.alt || "إعلان", loading: "lazy" });
      var link = App.h("a", { href: /^https:\/\//.test(App.cfg.ads.link || "") ? App.cfg.ads.link : "#", rel: "noopener sponsored" }, img);
      slot.appendChild(link);
      slot.hidden = false;
    }
  }
})();
