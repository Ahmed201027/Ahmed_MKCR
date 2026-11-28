/* Ahmed_MKCR — post.js : صفحة البوست (تحميل، لايك، تعليقات) */
(function () {
  "use strict";

  var post = null;

  function param(name) {
    try { return new URLSearchParams(location.search).get(name) || ""; } catch (e) { return ""; }
  }

  if (window.App && window.App.booted) { init(); } else { document.addEventListener("app:ready", init); }

  async function init() {
    var App = window.App;
    var $ = App.$, $$ = App.$$, h = App.h;

    var id = param("id");
    var loading = $("#postLoading");
    var errorBox = $("#postError");

    if (!id) {
      loading.hidden = true;
      errorBox.hidden = false;
      return;
    }

    try {
      post = await App.api.getPost(id);
    } catch (e) {
      console.error(e);
      post = null;
    }

    loading.hidden = true;

    if (!post) {
      errorBox.hidden = false;
      return;
    }

    /* البوست غير المنشور يظهر للمالك بس */
    if (post.status !== "approved" && !App.isOwner()) {
      errorBox.hidden = false;
      return;
    }

    render(post);

    function render(p) {
      $("#postView").hidden = false;
      document.title = p.title + " — " + App.cfg.siteName;

      $("#postTitle").textContent = p.title;
      $("#postAuthor").textContent = (p.author && p.author.username) || "مستخدم";
      $("#postDate").textContent = App.fmtDate(p.publishedAt || p.createdAt);
      $("#postDownloads").textContent = App.fmtNum(p.downloads) + " تحميل";
      $("#postBody").textContent = p.body;

      if (p.category) {
        $("#postCategory").textContent = p.category.name;
        $("#crumbCat").textContent = p.category.name;
        $("#sideCategory").textContent = p.category.name;
      } else {
        $("#postCategory").hidden = true;
      }
      if (p.status !== "approved") {
        var st = $("#postStatus");
        st.hidden = false;
        st.textContent = p.status === "pending" ? "بانتظار المراجعة" : "مرفوض";
      }

      $("#sideAuthor").textContent = (p.author && p.author.username) || "مستخدم";
      $("#sideDate").textContent = App.fmtDate(p.publishedAt || p.createdAt);
      $("#sideDownloads").textContent = App.fmtNum(p.downloads);
      $("#modName").textContent = p.mod.name || "ملف المود";
      $("#modSize").textContent = p.mod.size ? App.fmtSize(p.mod.size) : "";

      /* المعرض */
      var gallery = $("#postGallery");
      gallery.textContent = "";
      (p.images || []).forEach(function (src) {
        var url = App.safeUrl(src);
        if (!url) return;
        gallery.appendChild(h("img", { src: url, alt: p.title, loading: "lazy", decoding: "async" }));
      });

      /* الفيديو */
      if (p.video) {
        var vurl = App.safeUrl(p.video);
        if (vurl) {
          var box = $("#postVideo");
          box.appendChild(h("video", { controls: true, preload: "metadata", playsinline: true, src: vurl }));
          box.hidden = false;
        }
      }

      /* التحميل */
      var dl = $("#downloadBtn");
      var modUrl = App.safeUrl(p.mod.url);
      if (modUrl) {
        dl.href = modUrl;
        dl.setAttribute("download", p.mod.name || "mod.zip");
        dl.setAttribute("rel", "noopener");
        dl.addEventListener("click", function () { App.api.incrementDownloads(p.id); });
      } else {
        dl.hidden = true;
        $("#modName").textContent = "ملف المود مش مرفوع";
      }

      /* اللايك */
      var likeBtn = $("#likeBtn");
      var likeCount = $("#likeCount");
      likeCount.textContent = App.fmtNum(p.likes);
      var liked = false;

      function paintLike() {
        likeBtn.classList.toggle("is-liked", liked);
        likeBtn.setAttribute("aria-pressed", liked ? "true" : "false");
        $(".like-label", likeBtn).textContent = liked ? "أعجبني" : "إعجاب";
      }

      (async function () {
        if (!App.state.user) return;
        try {
          var mine = await App.api.myLikes([p.id]);
          liked = mine.indexOf(p.id) !== -1;
          paintLike();
        } catch (e) { /* ignore */ }
      })();

      likeBtn.addEventListener("click", async function () {
        if (!App.state.user) {
          App.toast("سجّل دخول عشان تعمل لايك", "error");
          setTimeout(function () { location.href = "auth.html?next=" + encodeURIComponent("post.html?id=" + p.id); }, 700);
          return;
        }
        var next = !liked;
        try {
          var res = await App.api.toggleLike(p.id, next);
          liked = res.liked;
          p.likes = res.count;
          likeCount.textContent = App.fmtNum(res.count);
          paintLike();
        } catch (e) {
          App.toast(e.message || "مش قادر أسجل الإعجاب", "error");
        }
      });

      /* نسخ الرابط */
      $("#shareBtn").addEventListener("click", async function () {
        var url = location.href;
        try {
          if (navigator.share) { await navigator.share({ title: p.title, url: url }); return; }
          await navigator.clipboard.writeText(url);
          App.toast("تم نسخ الرابط", "ok");
        } catch (e) {
          App.toast("انسخ الرابط من شريط العنوان", "error");
        }
      });

      /* التعليقات */
      var commentForm = $("#commentForm");
      var commentInput = $("#commentInput");
      var commentBtn = $("#commentSubmit");
      var list = $("#commentList");
      var emptyC = $("#commentsEmpty");

      if (App.state.user) {
        commentInput.disabled = false;
        commentBtn.disabled = false;
        $("#commentHint").textContent = "كن محترم، والتعليق بيظهر على طول.";
      } else {
        commentInput.disabled = true;
        $("#commentHint").innerHTML = "";
        $("#commentHint").appendChild(document.createTextNode("سجّل دخول عشان تعلّق — "));
        var a = h("a", { href: "auth.html?next=" + encodeURIComponent("post.html?id=" + p.id) }, "دخول");
        a.style.color = "var(--brand)";
        $("#commentHint").appendChild(a);
      }

      function commentNode(c) {
        var node = h("div", { class: "comment" });
        var head = h("div", { class: "comment-head" },
          h("strong", {}, (c.author && c.author.username) || "مستخدم"),
          h("span", { class: "muted" }, App.relTime(c.createdAt))
        );
        var canDelete = App.state.user && (App.state.user.id === c.authorId || App.isOwner());
        if (canDelete) {
          var del = h("button", { class: "comment-del", type: "button", "aria-label": "حذف التعليق" }, "حذف");
          del.addEventListener("click", async function () {
            if (!confirm("تحذف التعليق؟")) return;
            try {
              await App.api.deleteComment(c.id);
              node.remove();
              refreshCommentCount();
            } catch (e) { App.toast("مش قادر أحذف التعليق", "error"); }
          });
          head.appendChild(del);
        }
        node.appendChild(head);
        node.appendChild(h("p", { class: "comment-body" }, c.body));
        return node;
      }

      async function loadComments() {
        try {
          var rows = await App.api.listComments(p.id);
          list.textContent = "";
          rows.forEach(function (c) { list.appendChild(commentNode(c)); });
          emptyC.hidden = rows.length > 0;
          $("#commentCount").textContent = rows.length ? "(" + rows.length + ")" : "";
        } catch (e) {
          console.error(e);
        }
      }

      function refreshCommentCount() {
        var n = list.children.length;
        emptyC.hidden = n > 0;
        $("#commentCount").textContent = n ? "(" + n + ")" : "";
      }

      commentForm.addEventListener("submit", async function (ev) {
        ev.preventDefault();
        var text = commentInput.value.trim();
        if (!App.V.comment(text)) {
          App.toast("التعليق لازم يكون من حرف لـ 1000 حرف", "error");
          return;
        }
        commentBtn.disabled = true;
        try {
          var c = await App.api.addComment(p.id, text);
          list.appendChild(commentNode(c));
          commentInput.value = "";
          refreshCommentCount();
          App.toast("تم إضافة التعليق", "ok");
        } catch (e) {
          App.toast(e.message || "مش قادر أضيف التعليق", "error");
        } finally {
          commentBtn.disabled = false;
        }
      });

      loadComments();
    }
  }
})();
