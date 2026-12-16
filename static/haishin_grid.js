// 略称は content/haishin_names.json（鍵は記事を足すページと共通の gh-token）
// 放送枠の表：地上波／U-NEXT／組み合わせ（作品ごとに早いほうを1回だけ。優先は作品ごとに変えられる）
window.HSGrid = (function () {
  'use strict';
  var WD = '月火水木金土日', EVE = 21 * 60, data, root, edit = false, msg = '';
  var CH = { 'TOKYO MX': 'mx', 'テレビ東京': 'tx', '日本テレビ': 'ntv', 'TBS': 'tbs', 'フジテレビ': 'cx', 'テレビ朝日': 'ex', 'NHK総合': 'nhk', 'NHK Eテレ': 'nhk', 'U-NEXT': 'un' };
  var SHORT = { 'TOKYO MX': 'MX', 'テレビ東京': 'テレ東', '日本テレビ': '日テレ', 'フジテレビ': 'フジ', 'テレビ朝日': 'テレ朝', 'NHK総合': 'NHK', 'NHK Eテレ': 'Eテレ' };
  var get = function (k, d) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } };
  var set = function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  var mode = get('hs_grid', 'mix'), pref = get('hs_pref', {});
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function hm(m) { return Math.floor(m / 60) + ':' + ('0' + m % 60).slice(-2); }
  function at(x) { return WD[x.wd] + ' ' + hm(x.m); }
  function now() { return new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 16); }
  function timed(w) { return w.un && w.un.m != null; }
  function auto(w) { return !timed(w) ? 'tv' : !w.tv.length ? 'un' : w.tv[0].d <= 0 ? 'un' : 'tv'; }
  function both(w) { return w.tv.length && timed(w); }
  function pick(w) { return both(w) && pref[w.id] ? pref[w.id] : auto(w); }
  // 最新話の再生ページ。取得のあとに次の話の時刻を過ぎていたら、古い話を開かないよう作品ページにする
  function passed(u) {
    if (u.next) return u.next <= now();
    if (u.m == null) return false;
    var g = new Date(data.generated + ':00Z'), x = new Date(Date.UTC(g.getUTCFullYear(), g.getUTCMonth(), g.getUTCDate() - 1, 0, u.m));
    for (var i = 0; i < 10; i++, x = new Date(+x + 864e5)) if ((new Date(+x - 4 * 3600e3).getUTCDay() + 6) % 7 === u.wd && x > g) return x.toISOString().slice(0, 16) <= now();
    return false;
  }
  function link(u) { return 'https://video.unext.jp/' + (u.ed && !passed(u) ? 'play/' + u.sid + '/' + u.ed : 'title/' + u.sid); }
  // 置く位置は15分きざみの近いほうにそろえる（24:26→24:30、25:05→25:00）。実際の時刻は「編集」で番組を押すと出る
  function cells() {
    var out = [];
    data.works.forEach(function (w) {
      var k = mode === 'mix' ? pick(w) : mode, x = k === 'un' ? (timed(w) ? w.un : null) : w.tv[0];
      if (x) out.push({ w: w, k: k, wd: x.wd, m: x.m, s: Math.round(x.m / 15) * 15, c: k === 'un' ? 'un' : CH[x.ch], fix: mode === 'mix' && both(w) && pref[w.id] && pref[w.id] !== auto(w) });
    });
    return out.sort(function (a, b) { return a.s - b.s || a.m - b.m || (a.w.t < b.w.t ? -1 : 1); });
  }
  function gapText(d) {
    var a = Math.abs(d), D = Math.floor(a / 1440), h = Math.floor(a % 1440 / 60), m = a % 60;
    return d === 0 ? '地上波と同時' : '地上波より' + (D ? D + '日' : '') + (h ? h + '時間' : '') + (m ? m + '分' : '') + (d < 0 ? '早い' : '遅い');
  }
  function tip(c) {
    var w = c.w, l = [w.t];
    w.tv.forEach(function (t) { l.push(t.ch + ' ' + at(t)); });
    if (timed(w)) l.push('U-NEXT ' + at(w.un) + (w.tv.length ? '（' + gapText(w.tv[0].d) + '）' : ''));
    return l.join('\n');
  }
  function cell(c, style) {
    var t = '<span' + (/\n/.test(c.w.n) ? ' class="br"' : '') + '>' + esc(c.w.n || c.w.t) + '</span>';
    var a = ' class="hg-c hgc-' + c.c + (c.one ? ' one' : '') + (edit && c.fix ? ' fix' : '') + '" title="' + esc(tip(c)) + '"' + (style ? ' style="' + style + '"' : '');
    if (edit) return '<button type="button" data-id="' + c.w.id + '"' + a + '>' + t + '</button>';
    return c.k === 'un' ? '<a href="' + link(c.w.un) + '" target="_blank" rel="noopener"' + a + '>' + t + '</a>' : '<div' + a + '>' + t + '</div>';
  }
  // 横に並ぶ数で文字の大きさを決める
  function size(n, wide) { return (wide ? [11, 9.5, 8.5] : [8.5, 8, 7])[Math.min(n, 3) - 1]; }
  // 21時から：時刻の位置に置き、重なる番組は横に並べる。行の高さは均一
  // スマホの金〜日（3列）も、月〜木（4列）と同じ列幅にする
  function fit(days, tw) { return days.length === 3 ? ' style="width:calc((100% - ' + tw + 'px) * .75 + ' + tw + 'px)"' : ''; }
  function timeline(cs, days, wide) {
    cs = cs.filter(function (c) { return days.indexOf(c.wd) >= 0; });
    if (!cs.length) return '';
    var tw = wide ? 44 : 34, RH = wide ? 42 : 30, base = Math.floor(Math.min.apply(null, cs.map(function (c) { return c.s; })) / 30) * 30;
    var n = Math.ceil((Math.max.apply(null, cs.map(function (c) { return c.s; })) + 30 - base) / 30), H = [], top = [0], by = {};
    for (var i = 0; i < n; i++) H.push(RH);
    days.forEach(function (d) {
      var l = cs.filter(function (c) { return c.wd === d; }), groups = [], end = -1;
      l.forEach(function (c) {
        if (c.s >= end) { groups.push([]); end = c.s + 30; } else end = Math.max(end, c.s + 30);
        groups[groups.length - 1].push(c);
      });
      groups.forEach(function (g) {
        var ends = [];
        g.forEach(function (c) { for (var k = 0; k < ends.length && ends[k] > c.s; k++); c.lane = k; ends[k] = c.s + 30; });
        g.forEach(function (c) {
          var N = ends.length, sp = 1;       // 右どなりが空いていれば、そこまで広げる
          while (c.lane + sp < N && !g.some(function (o) { return o.lane === c.lane + sp && Math.abs(o.s - c.s) < 30; })) sp++;
          c.f = size(Math.ceil(N / sp), wide); c.x = 100 / N * c.lane; c.w2 = 100 / N * sp; c.one = N === sp;
        });
      });
      by[d] = l;
    });
    H.forEach(function (x, i) { top.push(top[i] + x); });
    function pos(m) { var i = Math.floor((m - base) / 30); return i >= n ? top[n] : top[i] + (m - base) % 30 / 30 * H[i]; }
    return '<div class="hg-g"' + fit(days, tw) + '><div class="hg-tl" style="grid-template-columns:' + tw + 'px repeat(' + days.length + ',minmax(0,1fr))"><div class="hg-h">時間</div>' +
      days.map(function (d) { return '<div class="hg-h">' + WD[d] + '曜</div>'; }).join('') +
      '<div class="hg-times">' + H.map(function (x, i) { return '<div style="height:' + x + 'px">' + hm(base + i * 30) + '</div>'; }).join('') + '</div>' +
      days.map(function (d) {
        return '<div class="hg-col" style="height:' + top[n] + 'px">' + by[d].map(function (c) {
          var y = pos(c.s), h = pos(c.s + 30) - y - 1;
          return cell(c, 'top:' + y + 'px;height:' + h + 'px;left:' + c.x + '%;width:calc(' + c.w2 + '% - 1px);font-size:' + c.f + 'px');
        }).join('') + '</div>';
      }).join('') + '</div></div>';
  }
  // 21時より前：番組のある30分だけを行にして、同じ枠の番組は横に並べる
  function table(cs, days, wide) {
    var rows = {};
    cs.forEach(function (c) { if (days.indexOf(c.wd) >= 0) { var r = Math.floor(c.s / 30) * 30; (rows[r] = rows[r] || []).push(c); } });
    var ks = Object.keys(rows).map(Number).sort(function (a, b) { return a - b; });
    if (!ks.length) return '';
    var RH = wide ? 28 : 24;
    return '<div class="hg-g"' + fit(days, 34) + '><table class="hg-tb"><thead><tr><th class="t">時間</th>' + days.map(function (d) { return '<th>' + WD[d] + '曜</th>'; }).join('') + '</tr></thead><tbody>' + ks.map(function (k) {
      return '<tr style="height:' + RH + 'px"><th class="t">' + hm(k) + '</th>' + days.map(function (d) {
        var l = rows[k].filter(function (c) { return c.wd === d; });
        return '<td>' + (l.length ? '<div class="hg-r" style="height:' + (RH - 1) + 'px">' + l.map(function (c) { var f = size(l.length, wide); c.one = l.length === 1; return cell(c, 'font-size:' + f + 'px'); }).join('') + '</div>' : '') + '</td>';
      }).join('') + '</tr>';
    }).join('') + '</tbody></table></div>';
  }
  // ------------------------------------------------------------ 略称
  // 直した略称はまずこのブラウザに置き、「編集を終える」で1回にまとめて GitHub に保存する
  var API = 'https://api.github.com/repos/nzanke/anime-world/contents/content/haishin_names.json';
  var names = {}, mine = get('hs_names', { e: {}, at: 0 });       // at：保存した時刻（0＝まだ保存していない分がある）
  function unsaved() { return mine.at ? 0 : Object.keys(mine.e).length; }
  function applyNames() {
    // 保存して30分たてば公開側に反映済みなので、手元の控えは捨てる
    if (mine.at && Date.now() - mine.at > 18e5) { mine = { e: {}, at: 0 }; set('hs_names', mine); }
    data.works.forEach(function (w) { var v = w.id in mine.e ? mine.e[w.id] : (names[w.id] || {})['略称']; w.n = v || ''; });
  }
  function rename(w, v) {
    // 改行は表でもその位置で改行する。空の行と行の端の空白は落とす
    v = v.split(/\r?\n/).map(function (x) { return x.trim(); }).filter(Boolean).join('\n'); if (v === w.t) v = '';
    if (v === (w.n || '')) return;
    if (mine.at) mine.at = 0;
    mine.e[w.id] = v; set('hs_names', mine); applyNames();
  }
  function token() { try { return localStorage.getItem('gh-token') || ''; } catch (e) { return ''; } }
  function b64(t) { var b = new TextEncoder().encode(t), s = ''; b.forEach(function (x) { s += String.fromCharCode(x); }); return btoa(s); }
  function unb64(t) { return new TextDecoder().decode(Uint8Array.from(atob(t.replace(/\s/g, '')), function (c) { return c.charCodeAt(0); })); }
  function save() {
    var H = { Authorization: 'Bearer ' + token(), Accept: 'application/vnd.github+json' }, sent = JSON.stringify(mine.e);
    msg = '略称を保存しています…'; draw();
    function ok(r) { if (!r.ok) { var e = new Error(r.status); e.s = r.status; throw e; } return r.json(); }
    function go(again) {
      return fetch(API + '?ref=main&t=' + Date.now(), { headers: H, cache: 'no-store' }).then(ok).then(function (j) {
        var o = JSON.parse(unb64(j.content)), e = JSON.parse(sent), who = { name: 'nzanke', email: 'nzanke@users.noreply.github.com' };
        Object.keys(e).forEach(function (id) {
          var w = data.works.filter(function (x) { return x.id === id; })[0];
          if (e[id]) o[id] = { '題名': w ? w.t : (o[id] || {})['題名'], '略称': e[id] }; else delete o[id];
        });
        return fetch(API, { method: 'PUT', headers: H, body: JSON.stringify({ message: '放送枠の表の略称を変更（' + Object.keys(e).length + '件）', content: b64(JSON.stringify(o, null, 1) + '\n'), sha: j.sha, branch: 'main', committer: who, author: who }) }).then(ok);
      }).catch(function (e) { if (e.s === 409 && !again) return go(true); throw e; });
    }
    go().then(function () {
      if (JSON.stringify(mine.e) === sent) { mine.at = Date.now(); set('hs_names', mine); }
      msg = '略称を保存しました（ほかの端末には数分で反映）'; draw();
    }, function (e) {
      msg = '略称を保存できませんでした（' + (e.s === 401 ? '鍵が無効か期限切れです' : e.s === 403 || e.s === 404 ? '鍵にこのサイトへの書き込み権限がありません' : e.message) + '）。このブラウザには残っています'; draw();
      if (e.s === 401 || e.s === 403 || e.s === 404) keyPanel();
    });
  }
  function keyPanel() {
    var p = document.getElementById('hg-panel');
    p.innerHTML = '<b>GitHubの鍵</b><p>略称をほかの端末でも使えるように、サイトのデータへ書き込むための鍵です。記事を足すページと同じ鍵で、このブラウザだけに保存します。</p>' +
      '<form><input class="vh" type="text" name="username" autocomplete="username" value="anime-world" tabindex="-1" aria-hidden="true"><input id="hg-key" name="password" type="password" autocomplete="current-password" placeholder="鍵を貼り付け"><button class="pbtn on">保存</button><button type="button" class="pbtn">あとで</button></form>';
    p.hidden = false;
    p.querySelector('form').onsubmit = function (e) { e.preventDefault(); var v = document.getElementById('hg-key').value.trim(); if (!v) return; try { localStorage.setItem('gh-token', v); } catch (x) {} save(); };
    p.querySelector('button[type=button]').onclick = function () { p.hidden = true; };
  }
  function panel(w) {
    var p = document.getElementById('hg-panel'), cur = pref[w.id] || 'auto', tv = w.tv[0];
    function b(k, t) { return '<button type="button" data-k="' + k + '"' + ' class="pbtn' + (cur === k ? ' on' : '') + '">' + t + '</button>'; }
    p.innerHTML = '<b>' + esc(w.t) + '</b><form><textarea id="hg-name" rows="3" aria-label="表に出す題名" placeholder="空なら正式な題名">' + esc(w.n || w.t) + '</textarea><button class="pbtn on">決定</button><button type="button" class="pbtn" data-k="">閉じる</button></form><p>改行した位置で、表でも改行します。空にすると正式な題名に戻ります。</p>' +
      '<p>' + w.tv.map(function (t) { return esc(t.ch) + ' ' + at(t); }).concat(timed(w) ? ['U-NEXT ' + at(w.un)] : []).join('　') + '</p>' +
      (both(w) && mode === 'mix' ? '<p>どちらで表に載せるか（U-NEXTは' + gapText(tv.d) + (tv.guess ? '・曜日からの推定' : '') + '）</p><div>' + b('auto', '自動（' + (auto(w) === 'un' ? 'U-NEXT' : '地上波') + '）') + b('tv', esc(tv.ch) + ' ' + at(tv)) + b('un', 'U-NEXT ' + at(w.un)) + '</div>' : '');
    p.hidden = false;
    var input = document.getElementById('hg-name');
    p.querySelector('form').onsubmit = function (e) { e.preventDefault(); rename(w, input.value); draw(); };
    Array.prototype.forEach.call(p.querySelectorAll('button[data-k]'), function (x) {
      x.onclick = function () { var k = x.dataset.k; if (k) { rename(w, input.value); if (k === 'auto') delete pref[w.id]; else pref[w.id] = k; set('hs_pref', pref); } draw(); };
    });
  }
  // 枠に入りきらない題名だけ、入る長さまで縮めて「…」を付ける（文字の下が欠けないよう、行の途中では切らない）
  function trim() {
    Array.prototype.forEach.call(root.querySelectorAll('.hg-c'), function (c) {
      var s = c.firstChild, t = s.dataset.t || (s.dataset.t = s.textContent), H = c.clientHeight;
      s.textContent = t;
      if (s.offsetHeight <= H) return;
      var a = 1, b = t.length - 1;
      while (a < b) { var m = Math.ceil((a + b) / 2); s.textContent = t.slice(0, m) + '…'; if (s.offsetHeight <= H) a = m; else b = m - 1; }
      s.textContent = t.slice(0, a).replace(/[\s　]+$/, '') + '…';
    });
  }
  function draw() {
    var cs = cells(), eve = cs.filter(function (c) { return c.s >= EVE; }), day = cs.filter(function (c) { return c.s < EVE; });
    var wide = window.innerWidth >= 900, A = [0, 1, 2, 3], B = [4, 5, 6], all = A.concat(B);
    var chs = {}; cs.forEach(function (c) { chs[c.k === 'un' ? 'U-NEXT' : c.w.tv[0].ch] = 1; });
    var h = '<div class="dbar"><div class="seg">' + [['mix', '組み合わせ'], ['tv', '地上波'], ['un', 'U-NEXT']].map(function (t) { return '<button type="button" data-m="' + t[0] + '"' + (mode === t[0] ? ' class="on"' : '') + '>' + t[1] + '</button>'; }).join('') + '</div>' +
      '<div class="dday">' + data.cour[0] + '年' + '冬春夏秋'[data.cour[1] - 1] + '・<b>' + cs.length + '</b>作品・' + data.generated.slice(5).replace('-', '/').replace('T', ' ') + ' 取得</div>' +
      '<div class="dbtn">' + (edit && mode === 'mix' && Object.keys(pref).length ? '<button type="button" class="pbtn" id="hg-reset">優先を全部自動に</button>' : '') + '<button type="button" class="pbtn' + (edit ? ' act' : '') + '" id="hg-edit">' + (edit ? '編集を終える' : '編集') + '</button></div></div>' +
      '<div class="hg-leg">' + ['TOKYO MX', 'テレビ東京', '日本テレビ', 'TBS', 'フジテレビ', 'テレビ朝日', 'NHK総合', 'NHK Eテレ', 'U-NEXT'].filter(function (c) { return chs[c]; }).map(function (c) { return '<span class="hgc-' + CH[c] + '">' + (wide ? c : SHORT[c] || c) + '</span>'; }).join('') + '</div>' +
      (edit || msg || unsaved() ? '<p class="hs-note">' + (msg ? esc(msg) : edit ? '作品を押すと、題名（略称・改行）と、地上波・U-NEXTのどちらで載せるかを変えられます。' : '保存していない略称が' + unsaved() + '件あります。「編集」→「編集を終える」で保存します。') + '</p>' : '');
    h += wide ? timeline(eve, all, true) : timeline(eve, A) + timeline(eve, B);
    if (day.length) h += '<h3>21時より前</h3>' + (wide ? table(day, all, true) : table(day, A) + table(day, B));
    var nt = data.works.filter(function (w) { return w.un && w.un.m == null && mode !== 'tv'; });
    if (nt.length) h += '<details class="hs-note"><summary>U-NEXTの更新時刻が不明の' + nt.length + '作品</summary>' + nt.map(function (w) { return '<a href="' + link(w.un) + '" target="_blank" rel="noopener">' + esc(w.t) + '</a>' + (w.un.wd != null ? '（' + WD[w.un.wd] + '曜更新）' : ''); }).join('、') + '</details>';
    root.innerHTML = h + '<div id="hg-panel" hidden></div>';
    trim();
    if (document.fonts && document.fonts.status !== 'loaded') document.fonts.ready.then(trim);
    Array.prototype.forEach.call(root.querySelectorAll('.seg button'), function (b) { b.onclick = function () { mode = b.dataset.m; set('hs_grid', mode); draw(); }; });
    var e = document.getElementById('hg-edit'), r = document.getElementById('hg-reset');
    if (e) e.onclick = function () { edit = !edit; msg = ''; draw(); if (!edit && unsaved()) { if (token()) save(); else keyPanel(); } };
    if (r) r.onclick = function () { pref = {}; set('hs_pref', pref); draw(); };
    Array.prototype.forEach.call(root.querySelectorAll('button[data-id]'), function (b) { b.onclick = function () { panel(data.works.filter(function (w) { return w.id === b.dataset.id; })[0]); }; });
  }
  var last = window.innerWidth >= 900;
  window.addEventListener('resize', function () { var n = window.innerWidth >= 900; if (n !== last) { last = n; if (root && root.querySelector('.dbar')) draw(); } });
  return { render: function (el, d, n) { root = el; data = d; names = n || {}; applyNames(); draw(); } };
})();
