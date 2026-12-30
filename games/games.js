(function () {
  'use strict';
  window.addEventListener('error', function (e) { window.__gErr = (e.message || '') + ' @' + (e.lineno || 0); });
  window.addEventListener('unhandledrejection', function (e) { window.__gErr = 'rej:' + ((e.reason && e.reason.message) || e.reason); });

  var cfg = window.SITE_CONFIG || {};
  var client = null;
  var LIMITS = { codeMax: 2000000, coverMB: 5, apkMB: 50, shots: 5 };

  function db() {
    if (client) return client;
    if (!window.supabase || !window.supabase.createClient) throw new Error('مكتبة Supabase مش محمّلة');
    client = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey, {
      auth: { persistSession: true, autoRefreshToken: false, detectSessionInUrl: false }
    });
    return client;
  }

  var App = window.App || {};
  function h(tag, attrs) {
    if (App.h) return App.h.apply(null, arguments);
    var e = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      if (k === 'class') e.className = attrs[k];
      else if (k === 'text') e.textContent = attrs[k];
      else if (k.indexOf('on') === 0 && typeof attrs[k] === 'function') e.addEventListener(k.slice(2), attrs[k]);
      else if (attrs[k] != null && attrs[k] !== false) e.setAttribute(k, attrs[k]);
    });
    Array.prototype.slice.call(arguments, 2).forEach(function (c) {
      if (c == null || c === false) return;
      e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    });
    return e;
  }
  var $ = function (s) { return document.querySelector(s); };
  var $$ = function (s) { return Array.prototype.slice.call(document.querySelectorAll(s)); };
  function toast(msg, kind) {
    if (App.toast) return App.toast(msg, kind);
    var t = document.createElement('div');
    t.className = 'g-toast';
    t.textContent = msg;
    document.body.appendChild(t);
    setTimeout(function () { t.remove(); }, 3500);
  }
  var fmtSize = App.fmtSize || function (n) { return (Number(n) || 0) + ' بايت'; };
  var relTime = App.relTime || function () { return ''; };
  var fmtNum = App.fmtNum || function (n) { return String(Number(n) || 0); };

  // ---------- data ----------
  var CARD_COLS = 'id,kind,title,description,category,version,cover_path,file_size,downloads,created_at,published_at,owner:profiles!games_owner_id_fkey(username)';

  function mediaUrl(path) {
    if (!path) return '';
    if (/^https?:/i.test(path)) return path;
    var r = db().storage.from('games-media').getPublicUrl(path);
    return (r && r.data && r.data.publicUrl) || '';
  }
  function appUrl(path) {
    if (!path) return '';
    if (/^https?:/i.test(path)) return path;
    var r = db().storage.from('game-apps').getPublicUrl(path);
    return (r && r.data && r.data.publicUrl) || '';
  }

  async function listGames(opts) {
    opts = opts || {};
    var limit = opts.limit || 12;
    var page = opts.page || 0;
    var q = db().from('games').select(CARD_COLS, { count: 'exact' }).eq('status', 'approved');
    if (opts.kind) q = q.eq('kind', opts.kind);
    if (opts.category) q = q.eq('category', opts.category);
    var term = String(opts.q || '').replace(/[%,()*\\]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
    if (term) q = q.or('title.ilike.%' + term + '%,description.ilike.%' + term + '%');
    q = q.order('created_at', { ascending: false }).range(page * limit, page * limit + limit - 1);
    var r = await q;
    if (r.error) throw r.error;
    var total = typeof r.count === 'number' ? r.count : (r.data || []).length;
    return { items: (r.data || []).map(normalize), total: total, page: page, hasMore: (page + 1) * limit < total };
  }

  async function listGamesByStatus(status, limit) {
    var r = await db().from('games').select(CARD_COLS + ',status').eq('status', status)
      .order('created_at', { ascending: status === 'pending' }).limit(limit || 50);
    if (r.error) throw r.error;
    return (r.data || []).map(normalize);
  }

  async function getGame(id) {
    var r = await db().from('games').select('*, owner:profiles!games_owner_id_fkey(username,role)').eq('id', id).maybeSingle();
    if (r.error) throw r.error;
    if (!r.data) return null;
    var g = normalize(r.data);
    g.code = r.data.code || '';
    g.filePath = r.data.file_path || '';
    g.fileName = r.data.file_name || '';
    g.status = r.data.status;
    g.reviewNote = r.data.review_note || '';
    g.ownerRole = r.data.owner ? r.data.owner.role : '';
    return g;
  }

  function normalize(row) {
    return {
      id: row.id,
      kind: row.kind === 'app' ? 'app' : 'game',
      title: row.title,
      description: row.description,
      category: row.category,
      version: row.version,
      cover: mediaUrl(row.cover_path),
      shots: (row.shots || []).map(mediaUrl).filter(Boolean),
      fileSize: row.file_size || 0,
      downloads: row.downloads || 0,
      status: row.status,
      owner: (row.owner && row.owner.username) || 'عضو',
      createdAt: row.created_at,
      publishedAt: row.published_at || row.created_at
    };
  }

  async function upload(bucket, path, file, type) {
    var r = await db().storage.from(bucket).upload(path, file, {
      cacheControl: '3600', upsert: false, contentType: type || file.type || 'application/octet-stream'
    });
    if (r.error) throw r.error;
    return r.data.path;
  }

  async function createGame(p) {
    var s = await db().auth.getSession();
    var user = s && s.data && s.data.session && s.data.session.user;
    if (!user) { var e = new Error('لازم تسجل دخول'); e.code = 'no_session'; throw e; }
    var row = {
      owner_id: user.id,
      kind: p.kind,
      title: p.title,
      description: p.description,
      category: p.category || 'عام',
      version: p.version || '1.0',
      cover_path: p.cover || null,
      shots: p.shots || [],
      code: p.kind === 'game' ? p.code : null,
      file_path: p.kind === 'app' ? p.filePath : null,
      file_name: p.fileName || null,
      file_size: p.fileSize || 0,
      status: 'pending'
    };
    var r = await db().from('games').insert(row).select('id').single();
    if (r.error) throw r.error;
    return r.data.id;
  }

  async function ensureSession() {
    var s = await db().auth.getSession();
    if (s && s.data && s.data.session) return;
    try { await db().auth.refreshSession(); } catch (e) { /* ignore */ }
  }

  async function setStatus(id, status, note) {
    await ensureSession();
    var patch = { status: status, review_note: note || null };
    if (status === 'approved') patch.published_at = new Date().toISOString();
    var r = await db().from('games').update(patch).eq('id', id).select('id,status');
    if (r.error) throw r.error;
    if (!r.data || !r.data.length) throw new Error('مش مسموح بالتعديل ده (الصلاحية اترفضت)');
    return r.data[0];
  }

  async function removeGame(id) {
    await ensureSession();
    var r = await db().from('games').delete().eq('id', id).select('id');
    if (r.error) throw r.error;
    if (!r.data || !r.data.length) throw new Error('مش مسموح بالحذف');
  }

  async function bumpDownloads(id) {
    try { await db().rpc('increment_game_downloads', { p_game_id: id }); } catch (e) { /* العدّاد مش حرج */ }
  }

  // ---------- ui ----------
  function card(g) {
    var href = 'game.html?id=' + encodeURIComponent(g.id);
    var media = h('a', { class: 'g-card-media', href: href, 'aria-label': g.title });
    if (g.cover) media.appendChild(h('img', { src: g.cover, alt: '', loading: 'lazy', decoding: 'async' }));
    else media.appendChild(h('span', { class: 'g-card-fallback' }, g.kind === 'app' ? 'تطبيق' : 'لعبة'));
    media.appendChild(h('span', { class: 'g-badge' }, g.kind === 'app' ? 'تطبيق' : 'لعبة'));
    var body = h('div', { class: 'g-card-body' },
      h('h3', { class: 'g-card-title' }, h('a', { href: href }, g.title)),
      h('p', { class: 'g-card-text' }, String(g.description || '').replace(/\s+/g, ' ').slice(0, 120) + (String(g.description || '').length > 120 ? '…' : '')),
      h('div', { class: 'g-card-meta' },
        h('span', {}, g.category),
        h('span', { class: 'g-dot' }),
        h('span', {}, g.owner),
        h('span', { class: 'g-dot' }),
        h('span', {}, relTime(g.publishedAt))
      ),
      h('div', { class: 'g-card-stats' },
        h('span', {}, '⬇ ' + fmtNum(g.downloads)),
        h('span', {}, g.fileSize > 0 ? fmtSize(g.fileSize) : 'يلعب في المتصفح')
      )
    );
    return h('article', { class: 'g-card' }, media, body);
  }

  function emptyBox(text) {
    return h('div', { class: 'g-empty' }, h('div', { class: 'g-empty-mark' }, '▢'), h('p', {}, text));
  }

  // ---------- pages ----------
  function whenApp(fn) {
    if (window.App && App.booted) return fn();
    document.addEventListener('app:ready', fn, { once: true });
  }

  function pageHome() {
    var state = { kind: '', q: '', page: 0, hasMore: true, busy: false };
    var grid = $('#gamesGrid'), more = $('#gamesMore'), empty = $('#gamesEmpty'), count = $('#gamesCount');
    var search = $('#gamesSearch');
    var items = [];

    async function load(reset) {
      if (state.busy) return;
      state.busy = true;
      if (reset) { state.page = 0; items = []; grid.textContent = ''; }
      more.disabled = true;
      try {
        var r = await listGames({ kind: state.kind, q: state.q, page: state.page, limit: 12 });
        items = items.concat(r.items);
        r.items.forEach(function (g) { grid.appendChild(card(g)); });
        state.hasMore = r.hasMore;
        more.hidden = !r.hasMore;
        empty.hidden = items.length > 0;
        count.textContent = r.total ? r.total + ' حاجة منشورة' : '';
        state.page += 1;
      } catch (e) {
        console.error(e);
        toast('مش قادر أجيب الألعاب: ' + (e.message || e), 'error');
        empty.hidden = items.length > 0;
      } finally {
        state.busy = false;
        more.disabled = false;
      }
    }

    $$('#gamesKinds .g-chip').forEach(function (chip) {
      chip.addEventListener('click', function () {
        $$('#gamesKinds .g-chip').forEach(function (c) { c.classList.remove('is-active'); });
        chip.classList.add('is-active');
        state.kind = chip.getAttribute('data-kind') || '';
        load(true);
      });
    });
    if (search) {
      var form = search.closest('form');
      if (form) form.addEventListener('submit', function (e) {
        e.preventDefault();
        state.q = search.value.trim().slice(0, 80);
        load(true);
      });
    }
    if (more) more.addEventListener('click', function () { load(false); });
    load(true);
  }

  function pageGame() {
    window.__pg = 'enter';
    var id = new URLSearchParams(location.search).get('id');
    var box = $('#gameBox');
    if (!id) { box.replaceChildren(emptyBox('مفيش لعبة محددة.')); return; }
    (async function () {
      window.__pg = 'fetch';
      var g;
      try {
        g = await Promise.race([
          getGame(id),
          new Promise(function (_, rej) { setTimeout(function () { rej(new Error('timeout 8s')); }, 8000); })
        ]);
      } catch (e) {
        box.replaceChildren(emptyBox('حصلت مشكلة في التحميل: ' + (e && e.message ? e.message : e)));
        return;
      }
      if (!g) { box.replaceChildren(emptyBox('اللعبة مش موجودة أو مش منشورة.')); return; }
      window.__pg = 'fetched';
      document.title = g.title + ' — ألعاب';

      var cover = g.cover ? h('img', { class: 'g-cover', src: g.cover, alt: '' }) : null;
      var shots = h('div', { class: 'g-shots' });
      g.shots.forEach(function (s) {
        shots.appendChild(h('img', { src: s, alt: '', loading: 'lazy' }));
      });

      var actions = h('div', { class: 'g-actions' });
      var stage = h('div', { class: 'g-stage', hidden: true });

      if (g.code) {
        var playBtn = h('button', { class: 'btn btn-primary', type: 'button' }, '▶ العب دلوقتي');
        playBtn.addEventListener('click', function () {
          if (!g.code) { toast('ملف اللعبة مش موجود', 'error'); return; }
          var blob = new Blob([g.code], { type: 'text/html' });
          var url = URL.createObjectURL(blob);
          var frame = h('iframe', {
            class: 'g-frame',
            sandbox: 'allow-scripts allow-pointer-lock',
            referrerpolicy: 'no-referrer',
            title: g.title
          });
          frame.src = url;
          stage.replaceChildren(frame, h('p', { class: 'g-hint' }, 'اللعبة بتشتغل في إطار معزول: مش بتوصل لكوكيز الموقع ولا لبياناتك.'));
          stage.hidden = false;
          playBtn.textContent = 'إعادة التشغيل';
          bumpDownloads(g.id);
          g.downloads += 1;
          var dEl = $('#gameDownloads');
          if (dEl) dEl.textContent = fmtNum(g.downloads);
          window.addEventListener('beforeunload', function () { URL.revokeObjectURL(url); }, { once: true });
        });
        actions.appendChild(playBtn);
      }
      if (g.filePath) {
        var dl = h('a', { class: 'btn btn-primary', href: appUrl(g.filePath), download: g.fileName || true, rel: 'noopener' }, g.kind === 'app' ? '⬇ نزّل التطبيق' : '⬇ نزّل اللعبة (APK)');
        dl.addEventListener('click', function () {
          bumpDownloads(g.id);
          g.downloads += 1;
          var dEl = $('#gameDownloads');
          if (dEl) dEl.textContent = fmtNum(g.downloads);
        });
        actions.appendChild(dl);
        actions.appendChild(h('span', { class: 'g-hint' }, (g.fileName || (g.kind === 'app' ? 'ملف التطبيق' : 'ملف اللعبة')) + ' — ' + fmtSize(g.fileSize)));
      }

      var pending = g.status !== 'approved' ? h('p', { class: 'g-note' }, g.status === 'pending' ? 'الحاجة دي لسه بانتظار المراجعة، مش ظاهرة للناس.' : 'الحاجة دي مرفوضة.') : null;

      if (App.isStaff && App.isStaff()) {
        var delBtn = h('button', { class: 'btn btn-ghost danger', type: 'button' }, 'حذف');
        delBtn.addEventListener('click', async function () {
          if (!confirm('تحذف الحاجة دي نهائيًا؟')) return;
          delBtn.disabled = true;
          try { await removeGame(g.id); toast('اتمسحت'); location.href = 'index.html'; }
          catch (err) { delBtn.disabled = false; toast('الحذف فشل: ' + (err && err.message ? err.message : err), 'error'); }
        });
        actions.appendChild(delBtn);
      }

      try {
      var parts = [
        h('div', { class: 'g-head' },
          h('div', { class: 'g-head-text' },
            h('p', { class: 'g-eyebrow' }, g.kind === 'app' ? 'تطبيق' : 'لعبة'),
            h('h1', {}, g.title),
            h('p', { class: 'g-meta' },
              h('span', {}, g.category), h('span', { class: 'g-dot' }),
              h('span', {}, 'إصدار ' + g.version), h('span', { class: 'g-dot' }),
              h('span', {}, 'بواسطة ' + g.owner), h('span', { class: 'g-dot' }),
              h('span', { id: 'gameDownloads' }, fmtNum(g.downloads) + ' تحميل')
            )
          ),
          cover
        ),
        pending,
        actions,
        stage,
        h('p', { class: 'g-desc' }, g.description),
        shots,
        h('p', { class: 'g-note' }, 'لو اللعبة مش بتفتح، جرّب متصفح تاني أو حدّثه. الألعاب بتشتغل من غير أي تثبيت.')
      ];
      box.replaceChildren.apply(box, parts.filter(function (x) { return x != null; }));
      } catch (err) { console.error(err); box.replaceChildren(emptyBox('حصلت مشكلة في عرض الصفحة: ' + (err && err.message ? err.message : err))); }
    })();
  }

  function pageSubmit() {
    var gate = $('#authGate'), form = $('#gameForm'), wrap = form;
    var status = $('#formStatus'), bar = $('#progress'), barFill = $('#progressFill');
    var kindRadios = $$('input[name="kind"]');
    var fileInput = $('#gameFile'), fileRow = $('#gameFileRow'), fileHint = $('#gameFileHint');
    var coverInput = $('#gameCover'), shotsInput = $('#gameShots');
    var ownerHint = $('#ownerHint');

    whenApp(async function () {
      var s = await db().auth.getSession();
      var user = s && s.data && s.data.session && s.data.session.user;
      if (!user) { gate.hidden = false; wrap.hidden = true; return; }
      gate.hidden = true; wrap.hidden = false;
      if (App.isStaff && App.isStaff()) ownerHint.hidden = false;

      function currentKind() {
        var v = 'game';
        kindRadios.forEach(function (r) { if (r.checked) v = r.value; });
        return v;
      }
      function syncKind() {
        var k = currentKind();
        if (k === 'app') {
          fileInput.setAttribute('accept', '.apk,application/vnd.android.package-archive');
          fileHint.textContent = 'ملف APK — حتى 50 ميجا';
          fileRow.hidden = true;
        } else {
          fileInput.setAttribute('accept', '.html,text/html');
          fileHint.textContent = 'ملف HTML واحد — حتى 2 ميجا (بيتشغّل في المتصفح، مش بيتحمّل كملف)';
          fileRow.hidden = true;
        }
      }
      kindRadios.forEach(function (r) { r.addEventListener('change', syncKind); });
      syncKind();

      fileInput.addEventListener('change', function () {
        var f = fileInput.files[0];
        if (!f) { fileRow.hidden = true; return; }
        fileRow.hidden = false;
        fileRow.textContent = f.name + ' — ' + fmtSize(f.size);
      });

      form.addEventListener('submit', async function (e) {
        e.preventDefault();
        if (form.dataset.busy === '1') return;
        var title = $('#gameTitle').value.trim();
        var desc = $('#gameDesc').value.trim();
        var category = $('#gameCategory').value.trim() || 'عام';
        var version = $('#gameVersion').value.trim() || '1.0';
        var kind = currentKind();
        var file = fileInput.files[0];
        var cover = coverInput.files[0];

        if (title.length < 4 || title.length > 120) return toast('العنوان من 4 لـ 120 حرف', 'error');
        if (desc.length < 20) return toast('الوصف 20 حرف على الأقل', 'error');
        if (!cover) return toast('اختار صورة غلاف', 'error');
        if (!file) return toast('اختار ملف اللعبة أو التطبيق', 'error');
        if (!$('#gameAgree').checked) return toast('لازم تأكد إن المحتوى بتاعك', 'error');

        var code = '';
        if (kind === 'game') {
          if (file.size > LIMITS.codeMax) return toast('ملف اللعبة أكبر من 2 ميجا', 'error');
          code = await file.text();
          if (!/<html|<!doctype|<canvas|<script/i.test(code)) return toast('الملف مش صفحة لعبة HTML', 'error');
        } else {
          if (!/\.apk$/i.test(file.name)) return toast('لازم ملف APK', 'error');
          if (file.size > LIMITS.apkMB * 1024 * 1024) return toast('ملف التطبيق أكبر من 50 ميجا', 'error');
        }
        if (cover.size > LIMITS.coverMB * 1024 * 1024) return toast('الغلاف أكبر من 5 ميجا', 'error');

        form.dataset.busy = '1';
        status.textContent = 'بيرفع…';
        bar.hidden = false; barFill.style.width = '10%';
        try {
          var stamp = Date.now() + '-' + Math.random().toString(36).slice(2, 8);
          barFill.style.width = '25%';
          var coverPath = await upload('games-media', user.id + '/cover-' + stamp + '.' + (cover.name.split('.').pop() || 'jpg').toLowerCase(), cover);

          var shotPaths = [];
          var shots = Array.prototype.slice.call(shotsInput.files || []).slice(0, LIMITS.shots);
          for (var i = 0; i < shots.length; i++) {
            if (shots[i].size > LIMITS.coverMB * 1024 * 1024) continue;
            shotPaths.push(await upload('games-media', user.id + '/shot-' + stamp + '-' + i + '.' + (shots[i].name.split('.').pop() || 'jpg').toLowerCase(), shots[i]));
          }
          barFill.style.width = '65%';

          var filePath = null, fileName = file.name, fileSize = file.size;
          if (kind === 'app') {
            filePath = await upload('game-apps', user.id + '/' + stamp + '-' + file.name.replace(/[^\w.\-]+/g, '-'), file, 'application/vnd.android.package-archive');
          }
          barFill.style.width = '85%';

          var id = await createGame({
            kind: kind, title: title, description: desc, category: category, version: version,
            cover: coverPath, shots: shotPaths, code: code, filePath: filePath, fileName: fileName, fileSize: fileSize
          });
          barFill.style.width = '100%';

          if (App.isStaff && App.isStaff()) {
            try { await setStatus(id, 'approved'); } catch (e2) { console.warn(e2); }
            status.textContent = 'اتنشر. ';
            location.href = 'game.html?id=' + encodeURIComponent(id);
            return;
          }
          status.textContent = 'وصل. هيظهر بعد المراجعة.';
          form.reset();
          setTimeout(function () { location.href = 'index.html'; }, 1200);
        } catch (err) {
          console.error(err);
          status.textContent = 'حصلت مشكلة: ' + (err.message || err);
          toast('الرفع فشل: ' + (err.message || err), 'error');
        } finally {
          form.dataset.busy = '0';
          setTimeout(function () { bar.hidden = true; barFill.style.width = '0'; }, 900);
        }
      });
    });
  }

  function pageModeration() {
    var gate = $('#modGate'), panel = $('#modPanel'), list = $('#modList'), empty = $('#modEmpty');
    whenApp(async function () {
      if (!App.isStaff || !App.isStaff()) { gate.hidden = false; return; }
      gate.hidden = true; panel.hidden = false;

      async function load() {
        list.textContent = '';
        var items = [];
        try { items = await listGamesByStatus('pending', 50); } catch (e) { toast(e.message || String(e), 'error'); }
        empty.hidden = items.length > 0;
        items.forEach(function (g) {
          var row = h('div', { class: 'mod-row' },
            g.cover ? h('img', { class: 'mod-thumb', src: g.cover, alt: '' }) : h('div', { class: 'mod-thumb mod-thumb-empty' }, '—'),
            h('div', { class: 'mod-body' },
              h('strong', {}, g.title),
              h('span', { class: 'mod-meta' }, (g.kind === 'app' ? 'تطبيق' : 'لعبة') + ' · ' + g.category + ' · ' + g.version + ' · ' + g.owner),
              h('a', { class: 'mod-link', href: 'game.html?id=' + encodeURIComponent(g.id), target: '_blank', rel: 'noopener' }, 'افتح المعاينة')
            ),
            h('div', { class: 'mod-actions' },
              h('button', { class: 'btn btn-primary btn-sm', type: 'button', onclick: function () { act(g.id, 'approved'); } }, 'موافقة'),
              h('button', { class: 'btn btn-ghost btn-sm', type: 'button', onclick: function () { act(g.id, 'rejected'); } }, 'رفض'),
              h('button', { class: 'btn btn-ghost btn-sm danger', type: 'button', onclick: function () { del(g.id); } }, 'حذف')
            )
          );
          list.appendChild(row);
        });
      }
      async function act(id, status) {
        try { await setStatus(id, status); toast(status === 'approved' ? 'اتنشر' : 'اترفض'); load(); }
        catch (e) { toast(e.message || String(e), 'error'); }
      }
      async function del(id) {
        if (!confirm('تحذف الحاجة دي نهائيًا؟')) return;
        try { await removeGame(id); toast('اتمسح'); load(); } catch (e) { toast(e.message || String(e), 'error'); }
      }
      $('#modRefresh').addEventListener('click', load);
      load();
    });
  }

  var page = document.body.getAttribute('data-page') || '';
  if (page === 'games') pageHome();
  else if (page === 'game') { if (window.App && App.booted) pageGame(); else document.addEventListener('app:ready', pageGame, { once: true }); }
  else if (page === 'games-submit') pageSubmit();
  else if (page === 'games-moderation') pageModeration();

  window.GamesAPI = {
    list: listGames, get: getGame, create: createGame, setStatus: setStatus,
    remove: removeGame, bump: bumpDownloads, mediaUrl: mediaUrl, appUrl: appUrl
  };
})();
