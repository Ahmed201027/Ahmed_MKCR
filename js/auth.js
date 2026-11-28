/* Ahmed_MKCR — auth.js : دخول وتسجيل حساب */
(function () {
  "use strict";

  if (window.App && window.App.booted) { init(); } else { document.addEventListener("app:ready", init); }

  async function init() {
    var App = window.App;
    var $ = App.$, $$ = App.$$;

    /* ---------- redirect آمن بعد الدخول ---------- */
    function safeNext() {
      var raw = "";
      try { raw = new URLSearchParams(location.search).get("next") || ""; } catch (e) { raw = ""; }
      if (/^(index|submit|admin|post|auth)\.html(\?[^#]*)?$/.test(raw)) return raw;
      return "index.html";
    }

    if (App.state.user) {
      var role = App.state.profile && App.state.profile.role;
      location.replace(role === "owner" && safeNext() === "index.html" ? "admin.html" : safeNext());
      return;
    }

    /* ---------- التابات ---------- */
    var tabLogin = $("#tabLogin");
    var tabRegister = $("#tabRegister");
    var panelLogin = $("#panelLogin");
    var panelRegister = $("#panelRegister");

    function showTab(which) {
      var isLogin = which === "login";
      tabLogin.classList.toggle("is-active", isLogin);
      tabRegister.classList.toggle("is-active", !isLogin);
      tabLogin.setAttribute("aria-selected", isLogin ? "true" : "false");
      tabRegister.setAttribute("aria-selected", isLogin ? "false" : "true");
      panelLogin.hidden = !isLogin;
      panelRegister.hidden = isLogin;
      try { history.replaceState(null, "", location.pathname + (isLogin ? "" : "#register")); } catch (e) { /* ignore */ }
    }

    tabLogin.addEventListener("click", function () { showTab("login"); });
    tabRegister.addEventListener("click", function () { showTab("register"); });
    if (location.hash === "#register") showTab("register");

    /* ---------- إظهار كلمة السر ---------- */
    $$("[data-toggle-pw]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var input = document.getElementById(btn.getAttribute("data-toggle-pw"));
        if (!input) return;
        var show = input.type === "password";
        input.type = show ? "text" : "password";
        btn.textContent = show ? "🙈" : "👁";
        btn.setAttribute("aria-label", show ? "إخفاء كلمة السر" : "إظهار كلمة السر");
      });
    });

    /* ---------- قوة كلمة السر ---------- */
    var regPw = $("#regPassword");
    var meter = $("#pwMeter");
    var colors = ["#f87171", "#fbbf24", "#facc15", "#34d399", "#22d3ee"];
    regPw.addEventListener("input", function () {
      var score = App.passwordScore(regPw.value);
      meter.style.width = (score / 4) * 100 + "%";
      meter.style.background = colors[score] || colors[0];
      var hint = $("#pwHint");
      if (!regPw.value) hint.textContent = "8 حروف على الأقل، وفيهم حرف ورقم.";
      else if (!App.V.password(regPw.value)) hint.textContent = "لازم 8 حروف على الأقل وفيها حرف ورقم.";
      else if (score <= 2) hint.textContent = "مقبولة، لكن الأفضل حروف كبيرة وصغيرة ورموز.";
      else hint.textContent = "كلمة سر قوية 👍";
    });

    /* ---------- تنبيهات ---------- */
    function alertBox(el, msg, kind) {
      el.hidden = false;
      el.className = "form-alert" + (kind ? " is-" + kind : "");
      el.textContent = msg;
    }
    function hideAlert(el) { el.hidden = true; el.textContent = ""; }

    function friendlyError(err) {
      var m = String((err && err.message) || "");
      if (/invalid login credentials/i.test(m)) return "الإيميل أو كلمة السر غلط.";
      if (/email not confirmed/i.test(m)) return "لازم تفعّل إيميلك الأول من الرسالة اللي جتلك.";
      if (/already registered|user already exists/i.test(m)) return "الإيميل ده مسجل قبل كده.";
      if (/password should be at least/i.test(m)) return "كلمة السر قصيرة جدًا.";
      if (/rate limit|too many/i.test(m)) return "محاولات كتير. استنى شوية وجرّب تاني.";
      if (/fetch|network|failed to fetch/i.test(m)) return "مشكلة في الاتصال. اتأكد من النت وإعدادات Supabase.";
      return m || "حصلت مشكلة، جرّب تاني.";
    }

    /* ---------- تسجيل الدخول ---------- */
    var loginForm = $("#loginForm");
    var loginAlert = $("#loginAlert");
    var loginStatus = $("#loginStatus");
    var loginBtn = $("#loginBtn");

    loginForm.addEventListener("submit", async function (ev) {
      ev.preventDefault();
      hideAlert(loginAlert);
      loginStatus.textContent = "";

      var email = $("#loginEmail").value.trim();
      var password = $("#loginPassword").value;

      if (!App.V.email(email)) { alertBox(loginAlert, "اكتب إيميل صحيح."); return; }
      if (!password) { alertBox(loginAlert, "اكتب كلمة السر."); return; }

      var left = App.lock.left(email);
      if (left > 0) {
        var mins = Math.ceil(left / 60000);
        alertBox(loginAlert, "محاولات دخول كتير غلط. جرّب تاني بعد " + mins + " دقيقة.", "warn");
        return;
      }

      loginBtn.disabled = true;
      loginStatus.textContent = "بيتم الدخول…";
      try {
        var user = await App.api.signIn(email, password);
        App.lock.clear(email);
        var prof = await App.api.profile(user.id);
        var dest = safeNext();
        if (dest === "index.html" && prof && prof.role === "owner") dest = "admin.html";
        loginStatus.textContent = "تم الدخول، بنحوّلك…";
        setTimeout(function () { location.href = dest; }, 350);
      } catch (err) {
        console.error(err);
        var state = App.lock.fail(email);
        var msg = friendlyError(err);
        if (state.until > Date.now()) {
          msg += " اتقفل الدخول لمدة " + App.lock.minutes + " دقيقة.";
        } else if (state.fails > 0) {
          msg += " فاضل " + (App.lock.max - state.fails) + " محاولة قبل القفل.";
        }
        alertBox(loginAlert, msg);
        loginStatus.textContent = "";
        loginBtn.disabled = false;
      }
    });

    /* ---------- حساب جديد ---------- */
    var regForm = $("#registerForm");
    var regAlert = $("#regAlert");
    var regStatus = $("#regStatus");
    var regBtn = $("#regBtn");

    regForm.addEventListener("submit", async function (ev) {
      ev.preventDefault();
      hideAlert(regAlert);
      regStatus.textContent = "";

      var name = $("#regName").value.trim();
      var email = $("#regEmail").value.trim();
      var pw = regPw.value;
      var pw2 = $("#regPassword2").value;

      if (!App.V.username(name)) { alertBox(regAlert, "اسم المستخدم لازم يكون من 3 لـ 24 حرف."); return; }
      if (!App.V.email(email)) { alertBox(regAlert, "اكتب إيميل صحيح."); return; }
      if (!App.V.password(pw)) { alertBox(regAlert, "كلمة السر لازم 8 حروف على الأقل وفيها حرف ورقم."); return; }
      if (pw !== pw2) { alertBox(regAlert, "كلمتين السر مش زي بعض."); return; }

      regBtn.disabled = true;
      regStatus.textContent = "بيتم إنشاء الحساب…";
      try {
        var res = await App.api.signUp(email, pw, name);
        if (res && res.needsConfirm) {
          alertBox(regAlert, "تم إنشاء الحساب. افتح إيميلك واضغط لينك التأكيد، وبعدها سجّل دخول.", "ok");
          regStatus.textContent = "";
          showTab("login");
          $("#loginEmail").value = email;
        } else {
          regStatus.textContent = "تم إنشاء الحساب، بنحوّلك…";
          setTimeout(function () { location.href = safeNext(); }, 400);
        }
      } catch (err) {
        console.error(err);
        alertBox(regAlert, friendlyError(err));
        regStatus.textContent = "";
      } finally {
        regBtn.disabled = false;
      }
    });

    /* ---------- حسابات الوضع التجريبي ---------- */
    if (App.demo && App.api.demoAccounts) {
      $("#demoHint").hidden = false;
      $("#demoOwnerEmail").textContent = App.api.demoAccounts.owner.email;
      $("#demoOwnerPass").textContent = App.api.demoAccounts.owner.password;
      $("#demoUserEmail").textContent = App.api.demoAccounts.user.email;
      $("#demoUserPass").textContent = App.api.demoAccounts.user.password;
    }
  }
})();
