// 自分の時間割：曜日ごとに並べた番組を、自分の見る曜日・時刻へドラッグで放り込む（PCだけ。配置も見られない時間もブラウザに保存する）
window.HSPlan = (function () {
  'use strict';
  var X = window.HSGrid, WD = '月火水木金土日', WEEK = 10080, END = 28 * 60, EVE = 21 * 60;
  var root, data, sel, cours, onCour, ST, key, paint = false, picked = null, msg = '', early = X.get('hs_early', false), only = X.get('hs_only', false);
  var day = X.get('hs_day', 0);             // 上の段に出す曜日（7＝すべて）
  var busy = X.get('hs_busy', {});          // 見られない時間：「曜日-分」→1
  var esc = X.esc, hm = X.hm;
  function store() { X.set('hs_plan_' + key, ST); }
  function work(id) { return data.works.filter(function (w) { return w.id === id; })[0]; }
  function abs(x) { return x.wd * 1440 + x.m; }
  function mod(a) { return (a % WEEK + WEEK) % WEEK; }
  // 見られる手段と、いちばん早い手段からの遅れ（分）
  function ways(w) {
    var k0 = X.pref(w), ks = k0 ? [k0] : X.opts(w), all = X.opts(w);
    var min = Math.min.apply(null, all.map(function (k) { return X.dist(w, k); }));
    return ks.map(function (k) { return { k: k, x: X.opt(w, k), d: X.dist(w, k) - min }; });
  }
  // 枠（曜日・開始）に置いたとき、どの手段で、最速からどれだけ遅れて見るか。地上波は放送と同じ枠なら生、ほかは録画
  function best(w, wd, t, force) {
    var s = wd * 1440 + t, l = [];
    ways(w).forEach(function (o) {
      if (force && force !== o.k) return;
      var r = abs(o.x), g = mod(r - s);               // 枠の途中で始まるなら、その時刻から見る
      var start = g < 30 && Math.round(g / 15) * 15 < 30 ? g : 0;
      if (WEEK - g <= 7 && o.k === 'tv') start = g - WEEK;      // 23:56開始を24:00の枠に置いたとき
      var lag = o.d + mod(s + start - r), live = o.k === 'tv' && (g === 0 || start !== 0);
      l.push({ k: o.k, lag: lag, at: t + start, rec: o.k === 'tv' && !live });
    });
    l.sort(function (a, b) { return a.rec - b.rec || a.lag - b.lag; });
    return l[0] || null;
  }
  function lagText(m) {
    if (m < 8) return '最速';
    var d = Math.floor(m / 1440), h = Math.floor(m % 1440 / 60), n = m % 60;
    return d ? d + '日' + (h ? h + '時間' : '') + '後' : h ? h + '時間' + (n ? n + '分' : '') + '後' : n + '分後';
  }
  function pool() { return data.works.filter(function (w) { return X.opts(w).length && (!only || !sel.length || sel.indexOf(w.s) >= 0); }); }
  function slots() { return { from: early ? 4 * 60 : EVE, to: END }; }
  function at(wd, t) { for (var id in ST.p) if (ST.p[id][0] === wd && ST.p[id][1] === t && work(id)) return id; return null; }
  function isBusy(wd, t) { return !!busy[wd + '-' + t]; }

  // 置く。先に番組があれば、表の中からの移動なら入れ替え、上の段からなら後ろへずらす
  function put(id, wd, t) {
    if (isBusy(wd, t)) { msg = '見られない時間に塗ってある枠です。'; return false; }
    var old = ST.p[id], occ = at(wd, t);
    if (occ === id) return true;
    if (occ && old) ST.p[occ] = [old[0], old[1]];
    else if (occ) {
      var c = occ, u = t + 30; delete ST.p[occ];
      while (c) {
        while (u < END && isBusy(wd, u)) u += 30;
        if (u >= END) break;                        // 入る枠がなければ上の段に戻る
        var n = at(wd, u); ST.p[c] = [wd, u]; if (n) delete ST.p[n]; c = n; u += 30;
      }
    }
    ST.p[id] = [wd, t]; msg = ''; store(); return true;
  }
  function take(id) { delete ST.p[id]; msg = ''; store(); }
  // 最速で自動配置：まだ置いていない番組を、表に出ている時間の空き枠へ、遅れがいちばん少なくなるように入れる
  function autoFill() {
    var S = slots(), free = [], n = 0, rest = 0;
    for (var d = 0; d < 7; d++) for (var t = S.from; t < S.to; t += 30) if (!isBusy(d, t) && !at(d, t)) free.push([d, t]);
    var list = pool().filter(function (w) { return !ST.p[w.id]; }).map(function (w) { return { w: w, n: ways(w).length }; });
    // 手段の少ない作品（地上波だけなど）から先に枠を取る
    list.sort(function (a, b) { return a.n - b.n || abs(ways(a.w)[0].x) - abs(ways(b.w)[0].x); });
    list.forEach(function (o) {
      var b = null, bi = -1;
      free.forEach(function (f, i) { var c = best(o.w, f[0], f[1]); if (c && (!b || c.rec - b.rec < 0 || c.rec === b.rec && c.lag < b.lag)) { b = c; bi = i; } });
      if (bi < 0) { rest++; return; }
      o.at = free.splice(bi, 1)[0]; n++;
    });
    // いま置いた番組どうし・空き枠との入れ替えで、遅れの合計が減るかぎり直す（自分で置いた番組は動かさない）
    var put = list.filter(function (o) { return o.at; }), memo = {};
    function cost(o, f) { var k = o.w.id + '/' + f; if (!(k in memo)) { var c = best(o.w, f[0], f[1]); memo[k] = c.lag + (c.rec ? 720 : 0); } return memo[k]; }
    for (var go = true, round = 0; go && round < 20; round++) {
      go = false;
      put.forEach(function (a, i) {
        free.forEach(function (f, j) { if (cost(a, f) < cost(a, a.at)) { free[j] = a.at; a.at = f; go = true; } });
        for (var j = i + 1; j < put.length; j++) { var b = put[j]; if (cost(a, b.at) + cost(b, a.at) < cost(a, a.at) + cost(b, b.at)) { var t = a.at; a.at = b.at; b.at = t; go = true; } }
      });
    }
    put.forEach(function (o) { ST.p[o.w.id] = o.at; });
    store(); msg = n + '作品を置きました。' + (rest ? '空きが足りず' + rest + '作品は置けませんでした。' : '');
  }

  function name(w) { return (w.n || w.t).replace(/\n/g, ''); }
  function source() {
    var by = [[], [], [], [], [], [], []], none = 0;
    pool().forEach(function (w) {
      if (ST.p[w.id]) { none++; return; }
      var o = ways(w).sort(function (a, b) { return a.d - b.d; })[0]; by[o.x.wd].push({ w: w, o: o });
    });
    by.forEach(function (l) { l.sort(function (a, b) { return a.o.x.m - b.o.x.m; }); });
    function cards(l) {
      return l.map(function (c) {
        return '<button type="button" class="hp-card hgc-' + X.color(c.w, c.o.k) + (picked === c.w.id ? ' pick' : '') + '" data-id="' + c.w.id + '" title="' + esc(c.w.t + '\n' + ways(c.w).map(function (o) { return X.kname(c.w, o.k) + ' ' + WD[o.x.wd] + ' ' + hm(o.x.m); }).join('\n')) + '"><i>' + hm(c.o.x.m) + '</i>' + esc(name(c.w)) + '</button>';
      }).join('');
    }
    var all = by.reduce(function (n, l) { return n + l.length; }, 0);
    return '<div class="hp-days">' + by.concat([0]).map(function (l, d) { return '<button type="button" data-day="' + d + '"' + (d === day ? ' class="on"' : '') + '>' + (d < 7 ? WD[d] + '曜' : 'すべて') + '<small>' + (d < 7 ? l.length : all) + '</small></button>'; }).join('') + '</div>' +
      '<div class="hp-src' + (day < 7 ? ' one' : '') + '" data-back="1">' + (day < 7 ? cards(by[day]) || '<p>この曜日の番組は、すべて表に置いてあります。</p>' : by.map(function (l, d) { return '<section><h4>' + WD[d] + '曜<small>' + l.length + '</small></h4>' + cards(l) + '</section>'; }).join('')) + '</div>';
  }
  function table() {
    var days = [0, 1, 2, 3, 4, 5, 6], S = slots(), RH = 34, tw = 44, n = (S.to - S.from) / 30, h;
    h = '<div class="hg-g"><div class="hg-tl hp-tl" style="grid-template-columns:' + tw + 'px repeat(' + days.length + ',minmax(0,1fr))"><div class="hg-h">時間</div>' + days.map(function (d) { return '<div class="hg-h">' + WD[d] + '曜</div>'; }).join('');
    for (var i = 0; i < n; i++) {
      var t = S.from + i * 30;
      h += '<div class="hp-t" style="height:' + RH + 'px">' + hm(t) + '</div>' + days.map(function (d) {
        var id = at(d, t), w = id && work(id), c = '';
        if (w) {
          var b = best(w, d, t, ST.p[id][2]) || best(w, d, t);
          c = '<button type="button" class="hg-c hp-in hgc-' + X.color(w, b.k) + (picked === id ? ' pick' : '') + '" data-id="' + id + '" title="' + esc(w.t + '\n' + X.kname(w, b.k) + (b.rec ? '（録画）' : '') + ' ' + hm(b.at) + '〜　' + lagText(b.lag)) + '"><span>' + esc(name(w)) + '</span><small>' + (b.at !== t ? hm(b.at) + ' ' : '') + esc(X.short(w, b.k)) + (b.rec ? '録画' : '') + '・' + lagText(b.lag) + '</small></button>';
        }
        return '<div class="hp-slot' + (isBusy(d, t) ? ' busy' : '') + '" data-wd="' + d + '" data-t="' + t + '" style="height:' + RH + 'px">' + c + '</div>';
      }).join('');
    }
    return h + '</div></div>';
  }
  function draw() {
    var n = Object.keys(ST.p).filter(work).length, y = window.scrollY, box = root.querySelector('.hp-src'), sy = box ? box.scrollTop : 0;
    function b(id, t, on) { return '<button type="button" class="pbtn' + (on ? ' act' : '') + '" id="' + id + '">' + t + '</button>'; }
    root.innerHTML = '<div class="dbar">' + X.courSelect(cours, data.key) + '<div class="dday"><b>' + n + '</b>作品を配置</div><div class="dbtn">' +
      (sel.length ? b('hp-only', '選んだ作品だけ', only) : '') + b('hp-early', '21時より前も出す', early) + b('hp-busy', paint ? '塗り終える' : '見られない時間を塗る', paint) + b('hp-auto', '最速で自動配置') + b('hp-clear', '全部外す') + '</div></div>' +
      '<p class="hs-note">' + (msg ? esc(msg) : paint ? '見られない枠を、なぞって塗ってください。もう一度なぞると消えます。' : picked ? '置きたい枠を押してください。' : '番組をつまんで、下の表の見たい曜日・時刻に落とします。上の段に戻すと外れます。') + '</p>' +
      source() + table() + '<div id="hg-panel" hidden></div>';
    root.classList.toggle('painting', paint);
    root.querySelector('.hp-src').scrollTop = sy; window.scrollTo(0, y);
    wire();
  }
  function wire() {
    var $ = function (s) { return root.querySelector(s); };
    $('#hg-cour').onchange = function () { picked = null; msg = ''; onCour(this.value); };
    if ($('#hp-only')) $('#hp-only').onclick = function () { only = !only; X.setOnly(only); draw(); };
    $('#hp-early').onclick = function () { early = !early; X.set('hs_early', early); draw(); };
    $('#hp-busy').onclick = function () { paint = !paint; picked = null; msg = ''; draw(); };
    $('#hp-auto').onclick = function () { autoFill(); draw(); };
    $('#hp-clear').onclick = function () { if (!this.dataset.ok) { this.dataset.ok = 1; this.textContent = 'もう一度押すと全部外します'; return; } ST.p = {}; msg = ''; store(); draw(); };
    [].forEach.call(root.querySelectorAll('.hp-days button'), function (b) { b.onclick = function () { day = +b.dataset.day; X.set('hs_day', day); picked = null; msg = ''; draw(); }; });
    root.onpointerdown = down;
  }
  // ------------------------------------------------------------ つまむ・落とす・塗る
  function slotAt(x, y) { var e = document.elementFromPoint(x, y); return e && e.closest ? { slot: e.closest('.hp-slot'), back: e.closest('[data-back]') } : {}; }
  function down(e) {
    if (e.button) return;
    var slot = e.target.closest('.hp-slot'), card = e.target.closest('[data-id]');
    if (paint) {
      if (!slot) return;
      e.preventDefault(); if (e.target.releasePointerCapture) try { e.target.releasePointerCapture(e.pointerId); } catch (x) {}
      var k0 = slot.dataset.wd + '-' + slot.dataset.t, on = !busy[k0];
      var brush = function (s) { if (!s) return; var k = s.dataset.wd + '-' + s.dataset.t; if (on) busy[k] = 1; else delete busy[k]; s.classList.toggle('busy', on); };
      brush(slot);
      var mv = function (v) { brush(slotAt(v.clientX, v.clientY).slot); };
      var up = function () { document.removeEventListener('pointermove', mv); document.removeEventListener('pointerup', up); document.removeEventListener('pointercancel', up); X.set('hs_busy', busy); };
      document.addEventListener('pointermove', mv); document.addEventListener('pointerup', up); document.addEventListener('pointercancel', up);
      return;
    }
    if (!card) {
      if (slot && picked) { var p = picked; picked = null; put(p, +slot.dataset.wd, +slot.dataset.t); draw(); }
      return;
    }
    var id = card.dataset.id, w = work(id), sx = e.clientX, sy = e.clientY, ghost = null, hot = null, mouse = e.pointerType !== 'touch', timer = null, lx = sx, ly = sy;
    if (mouse) e.preventDefault();
    function light(s) {
      if (hot && hot !== s) hot.classList.remove('hot', 'no');
      hot = s; if (!s) { ghost.querySelector('small').textContent = ''; return; }
      var bz = s.classList.contains('busy'), b = best(w, +s.dataset.wd, +s.dataset.t);
      s.classList.add(bz ? 'no' : 'hot');
      ghost.querySelector('small').textContent = WD[s.dataset.wd] + ' ' + hm(+s.dataset.t) + '　' + (bz ? '見られない時間' : X.kname(w, b.k) + (b.rec ? '（録画）' : '') + '・' + lagText(b.lag));
    }
    function follow() { ghost.style.transform = 'translate(' + (lx + 10) + 'px,' + (ly + 8) + 'px)'; light(slotAt(lx, ly).slot); }
    function move(v) {
      lx = v.clientX; ly = v.clientY;
      if (!ghost) {
        if (!mouse || Math.abs(lx - sx) + Math.abs(ly - sy) < 5) return;
        ghost = document.createElement('div'); ghost.className = 'hp-ghost ' + (card.className.match(/hgc-\w+/) || [''])[0]; ghost.innerHTML = '<b>' + esc(name(w)) + '</b><small></small>';
        document.body.appendChild(ghost); card.classList.add('drag'); document.body.classList.add('hp-dragging');
        // 画面の端では表を送る
        timer = setInterval(function () { var d = ly < 60 ? -14 : ly > window.innerHeight - 50 ? 14 : 0; if (d) { window.scrollBy(0, d); follow(); } }, 16);
      }
      follow();
    }
    function end(v) {
      document.removeEventListener('pointermove', move); document.removeEventListener('pointerup', end); document.removeEventListener('pointercancel', end); document.removeEventListener('keydown', esck);
      clearInterval(timer);
      if (!ghost) { if (v.type === 'pointerup' && Math.abs(v.clientX - sx) + Math.abs(v.clientY - sy) < 8) click(id, card); return; }
      ghost.remove(); document.body.classList.remove('hp-dragging');
      var h = v.type === 'pointerup' ? slotAt(v.clientX, v.clientY) : {};
      if (h.slot) put(id, +h.slot.dataset.wd, +h.slot.dataset.t); else if (h.back && ST.p[id]) take(id);
      picked = null; draw();
    }
    function esck(v) { if (v.key === 'Escape') end({ type: 'cancel' }); }
    document.addEventListener('pointermove', move); document.addEventListener('pointerup', end); document.addEventListener('pointercancel', end); document.addEventListener('keydown', esck);
  }
  // 押しただけのとき：置いてある番組は見る手段・再生・外す、上の段の番組は「選ぶ」
  function click(id, card) {
    if (picked && picked !== id && ST.p[id]) { var p = picked; picked = null; put(p, ST.p[id][0], ST.p[id][1]); draw(); return; }
    if (!ST.p[id]) { picked = picked === id ? null : id; msg = ''; draw(); return; }
    var w = work(id), P = ST.p[id], pn = root.querySelector('#hg-panel'), cur = best(w, P[0], P[1], P[2]) || best(w, P[0], P[1]);
    pn.innerHTML = '<b>' + esc(w.t) + '</b><p>' + WD[P[0]] + '曜 ' + hm(P[1]) + ' の枠</p><div>' + ways(w).map(function (o) {
      var b = best(w, P[0], P[1], o.k); return '<button type="button" class="pbtn' + (cur.k === o.k ? ' on' : '') + '" data-k="' + o.k + '">' + esc(X.kname(w, o.k)) + (b.rec ? '（録画）' : '') + '<small>' + hm(b.at) + '〜・' + lagText(b.lag) + '</small></button>';
    }).join('') + '</div><div style="margin-top:12px">' + (cur.k !== 'tv' ? '<a class="pbtn" href="' + X.link(w, cur.k) + '" target="_blank" rel="noopener">開く</a>' : '') + '<button type="button" class="pbtn" data-a="move">別の枠へ移す</button><button type="button" class="pbtn" data-a="out">外す</button><button type="button" class="pbtn" data-a="close">閉じる</button></div>';
    pn.hidden = false;
    pn.onclick = function (e) {
      var b = e.target.closest('button'); if (!b) return;
      if (b.dataset.k) { P[2] = b.dataset.k; store(); } else if (b.dataset.a === 'out') take(id); else if (b.dataset.a === 'move') picked = id;
      draw();
    };
  }
  return {
    render: function (el, d, n, s, cs, f) {
      root = el; data = d; sel = s; cours = cs; onCour = f; key = d.key; X.use(d, n); only = X.get('hs_only', false);
      ST = X.get('hs_plan_' + key, null) || { p: {} };
      draw();
    },
    leave: function () { paint = false; picked = null; msg = ''; if (root) { root.onpointerdown = null; root.classList.remove('painting'); } }
  };
})();
