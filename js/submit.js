/* Ahmed_MKCR — submit.js : صفحة رفع المود (سحب وإفلات + تحقق + رفع) */
(function () {
  "use strict";

  var picked = { images: [], video: null, mod: null };

  if (window.App && window.App.booted) { init(); } else { document.addEventListener("app:ready", init); }

  async function init() {
    var App = window.App;
    var $ = App.$, $$ = App.$$, h = App.h;

    if (!App.state.user) {
      $("#authGate").hidden = false;
      return;
    }
    $("#submitWrap").hidden = false;

    var owner = App.isOwner();
    if (owner) {
      $("#ownerHint").hidden = false;
      $("#afterNote").textContent = "أنت المالك: البوست بينشر على طول من غير مراجعة.";
    }

    var form = $("#submitForm");
    var statusEl = $("#formStatus");
    var progress = $("#progress");
    var progressFill = $("#progressFill");
    var submitBtn = $("#submitBtn");

    /* ---------- الأقسام ---------- */
    try {
      var cats = await App.api.listCategories();
      var sel = $("#category");
      cats.forEach(function (c) {
        sel.appendChild(h("option", { value: c.id }, c.name));
      });
    } catch (e) { /* مش حرج */ }

    /* ---------- عدّاد الشرح ---------- */
    var bodyEl = $("#body");
    bodyEl.addEventListener("input", function () {
      $("#bodyCount").textContent = String(bodyEl.value.length);
    });

    /* ---------- منطقة السحب ---------- */
    function wireDrop(zoneSel, inputSel, onFiles) {
      var zone = $(zoneSel);
      var input = $(inputSel);

      zone.addEventListener("click", function () { input.click(); });
      zone.addEventListener("keydown", function (ev) {
        if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); input.click(); }
      });
      ["dragenter", "dragover"].forEach(function (evName) {
        zone.addEventListener(evName, function (ev) { ev.preventDefault(); zone.classList.add("is-drag"); });
      });
      ["dragleave", "drop"].forEach(function (evName) {
        zone.addEventListener(evName, function (ev) { ev.preventDefault(); zone.classList.remove("is-drag"); });
      });
      zone.addEventListener("drop", function (ev) {
        var files = ev.dataTransfer && ev.dataTransfer.files;
        if (files && files.length) onFiles(files);
      });
      input.addEventListener("change", function () {
        if (input.files && input.files.length) onFiles(input.files);
        input.value = "";
      });
    }

    /* ---------- الصور ---------- */
    var previews = $("#imagePreviews");

    function renderPreviews() {
      previews.textContent = "";
      picked.images.forEach(function (item, i) {
        var box = h("div", { class: "preview" });
        box.appendChild(h("img", { src: item.url, alt: "" }));
        var rm = h("button", { class: "preview-remove", type: "button", "aria-label": "حذف الصورة" }, "✕");
        rm.addEventListener("click", function () {
          URL.revokeObjectURL(item.url);
          picked.images.splice(i, 1);
          renderPreviews();
        });
        box.appendChild(rm);
        previews.appendChild(box);
      });
    }

    function addImages(files) {
      var list = Array.prototype.slice.call(files);
      list.forEach(function (file) {
        if (picked.images.length >= App.cfg.limits.imagesPerPost) {
          App.toast("الحد الأقصى " + App.cfg.limits.imagesPerPost + " صور", "error");
          return;
        }
        var check = App.checkFile(file, "image");
        if (!check.ok) { App.toast(file.name + ": " + check.msg, "error"); return; }
        picked.images.push({ file: file, url: URL.createObjectURL(file) });
      });
      renderPreviews();
    }

    wireDrop("#dropImages", "#fileImages", addImages);

    /* ---------- الفيديو ---------- */
    function renderFileRow(rowSel, file, onRemove) {
      var row = $(rowSel);
      row.textContent = "";
      row.hidden = !file;
      if (!file) return;
      row.appendChild(h("span", { class: "file-name" }, file.name));
      row.appendChild(h("span", { class: "file-size" }, App.fmtSize(file.size)));
      var rm = h("button", { class: "icon-btn", type: "button", "aria-label": "حذف الملف" }, "✕");
      rm.addEventListener("click", onRemove);
      row.appendChild(rm);
    }

    function setVideo(files) {
      var file = files[0];
      var check = App.checkFile(file, "video");
      if (!check.ok) { App.toast(file.name + ": " + check.msg, "error"); return; }
      picked.video = file;
      renderFileRow("#videoRow", file, function () { picked.video = null; renderFileRow("#videoRow", null); });
    }

    function setMod(files) {
      var file = files[0];
      var check = App.checkFile(file, "mod");
      if (!check.ok) { App.toast(file.name + ": " + check.msg, "error"); return; }
      picked.mod = file;
      renderFileRow("#modRow", file, function () { picked.mod = null; renderFileRow("#modRow", null); });
    }

    wireDrop("#dropVideo", "#fileVideo", setVideo);
    wireDrop("#dropMod", "#fileMod", setMod);

    /* ---------- التحقق ---------- */
    function mark(sel, ok, msg) {
      var field = $(sel).closest(".field");
      if (!field) return;
      field.classList.toggle("is-invalid", !ok);
      var hint = $(".field-hint", field);
      if (hint && msg) hint.textContent = msg;
    }

    function validate() {
      var title = $("#title").value.trim();
      var body = bodyEl.value.trim();
      var agree = $("#agree").checked;

      var okTitle = App.V.title(title);
      mark("#title", okTitle, okTitle ? "من 4 لـ 120 حرف" : "العنوان لازم يكون من 4 لـ 120 حرف");

      var okBody = App.V.body(body);
      mark("#body", okBody, okBody ? "من 20 لـ 8000 حرف" : "الشرح لازم يكون 20 حرف على الأقل");

      if (!picked.mod) App.toast("لازم ترفع ملف المود", "error");
      if (!agree) App.toast("لازم توافق على شرط النشر", "error");

      return okTitle && okBody && !!picked.mod && agree;
    }

    /* ---------- الرفع ---------- */
    async function uploadFile(bucket, file) {
      var uid = App.state.user.id;
      var stamp = Date.now().toString(36);
      var path = uid + "/" + stamp + "-" + App.safeFileName(file.name);
      return await App.api.upload(bucket, path, file);
    }

    function setProgress(pct) {
      progress.hidden = false;
      progressFill.style.width = Math.max(0, Math.min(100, pct)) + "%";
    }

    form.addEventListener("submit", async function (ev) {
      ev.preventDefault();
      statusEl.textContent = "";
      if (!validate()) return;

      submitBtn.disabled = true;
      submitBtn.textContent = "بيتم الرفع…";
      setProgress(5);

      try {
        var imagePaths = [];
        var total = picked.images.length + (picked.video ? 1 : 0) + 1;
        var done = 0;

        for (var i = 0; i < picked.images.length; i++) {
          imagePaths.push(await uploadFile("media", picked.images[i].file));
          done++;
          setProgress(5 + (done / total) * 80);
        }

        var videoPath = null;
        if (picked.video) {
          videoPath = await uploadFile("media", picked.video);
          done++;
          setProgress(5 + (done / total) * 80);
        }

        var modPath = await uploadFile("mods", picked.mod);
        done++;
        setProgress(92);

        var created = await App.api.createPost({
          title: $("#title").value.trim(),
          body: bodyEl.value.trim(),
          categoryId: $("#category").value || null,
          images: imagePaths,
          video: videoPath,
          mod: { path: modPath, name: picked.mod.name, size: picked.mod.size },
          status: owner ? "approved" : "pending"
        });

        setProgress(100);
        $("#submitWrap").hidden = true;
        $("#submitDone").hidden = false;
        if (owner) {
          $("#doneTitle").textContent = "تم نشر المود";
          $("#doneText").textContent = "البوست اتنشر على طول لأنه من حساب المالك، وهو ظاهر في الرئيسية دلوقتي.";
          $("#doneLink").href = "post.html?id=" + encodeURIComponent(created.id);
          $("#doneLink").hidden = false;
        }
        window.scrollTo({ top: 0, behavior: "smooth" });
      } catch (err) {
        console.error(err);
        statusEl.textContent = "";
        App.toast(err.message || "الرفع فشل، جرّب تاني", "error");
        statusEl.textContent = "الرفع فشل. اتأكد من الاتصال وحجم الملفات، وجرّب تاني.";
        submitBtn.disabled = false;
        submitBtn.textContent = "إرسال للمراجعة";
        progress.hidden = true;
      }
    });

    $("#anotherBtn").addEventListener("click", function () {
      picked = { images: [], video: null, mod: null };
      form.reset();
      renderPreviews();
      renderFileRow("#videoRow", null);
      renderFileRow("#modRow", null);
      $("#bodyCount").textContent = "0";
      progress.hidden = true;
      progressFill.style.width = "0%";
      submitBtn.disabled = false;
      submitBtn.textContent = "إرسال للمراجعة";
      $("#submitDone").hidden = true;
      $("#submitWrap").hidden = false;
    });
  }
})();
