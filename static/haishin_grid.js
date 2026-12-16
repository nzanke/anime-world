// 放送枠の表：地上波／U-NEXT／組み合わせ（作品ごとに早いほうを1回だけ。優先は作品ごとに変えられる）
window.HSGrid = (function () {
  'use strict';
  var WD = '月火水木金土日', EVE = 22 * 60, data, root, edit = false;
  var CH = { 'TOKYO MX': 'mx', 'テレビ東京': 'tx', '日本テレビ': 'ntv', 'TBS': 'tbs', 'フジテレビ': 'cx', 'テレビ朝日': 'ex', 'NHK総合': 'nhk', 'NHK Eテレ': 'nhk', 'U-NEXT': 'un' };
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
  function cells() {
    var out = [];
    data.works.forEach(function (w) {
      var k = mode === 'mix' ? pick(w) : mode, x = k === 'un' ? (timed(w) ? w.un : null) : w.tv[0];
      if (x) out.push({ w: w, k: k, wd: x.wd, m: x.m, c: k === 'un' ? 'un' : CH[x.ch], fix: mode === 'mix' && both(w) && pref[w.id] && pref[w.id] !== auto(w) });
    });
    return out.sort(function (a, b) { return a.m - b.m || (a.w.t < b.w.t ? -1 : 1); });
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
  function cell(c, style, always) {
    var t = (always || c.m % 30 ? '<i>' + hm(c.m) + '</i>' : '') + '<span>' + esc(c.w.t) + '</span>' + (c.fix ? '<em>手動</em>' : '');
    var a = ' class="hg-c hgc-' + c.c + (edit && !both(c.w) ? ' off' : '') + '" title="' + esc(tip(c)) + '"' + (style ? ' style="' + style + '"' : '');
    if (edit) return both(c.w) ? '<button type="button" data-id="' + c.w.id + '"' + a + '>' + t + '</button>' : '<div' + a + '>' + t + '</div>';
    return c.k === 'un' ? '<a href="' + link(c.w.un) + '" target="_blank" rel="noopener"' + a + '>' + t + '</a>' : '<div' + a + '>' + t + '</div>';
  }
  function cls(d) { return d === 5 ? ' sat' : d === 6 ? ' sun' : ''; }

  // 広い画面：時刻の位置にそのまま置く（重なる番組は横に並べる）
  function timeline(cs) {
    var H = 62, hi = Math.max.apply(null, cs.map(function (c) { return c.m + 30; }).concat([26 * 60 + 30])); hi = Math.ceil(hi / 30) * 30;
    var n = (hi - EVE) / 30, h = '<div class="gwrap"><div class="hg-tl"><div class="hg-h">時間帯</div>';
    for (var d = 0; d < 7; d++) h += '<div class="hg-h' + cls(d) + '">' + WD[d] + '曜</div>';
    h += '<div class="hg-times">';
    for (var i = 0; i < n; i++) h += '<div style="height:' + H + 'px">' + hm(EVE + i * 30) + '</div>';
    h += '</div>';
    for (d = 0; d < 7; d++) {
      var l = cs.filter(function (c) { return c.wd === d; }), groups = [], end = -1;
      l.forEach(function (c) {
        if (c.m >= end) { groups.push([]); end = c.m + 30; } else end = Math.max(end, c.m + 30);
        groups[groups.length - 1].push(c);
      });
      h += '<div class="hg-col" style="height:' + n * H + 'px;background-size:100% ' + H + 'px">';
      groups.forEach(function (g) {
        var ends = [];
        g.forEach(function (c) { for (var k = 0; k < ends.length && ends[k] > c.m; k++); c.lane = k; ends[k] = c.m + 30; });
        g.forEach(function (c) {
          var W = 100 / ends.length;
          c.n = ends.length;
          h += cell(c, 'top:' + (c.m - EVE) / 30 * H + 'px;height:' + (H - 1) + 'px;left:' + W * c.lane + '%;width:calc(' + W + '% - 1px)' + (ends.length > 1 ? ';font-size:' + (ends.length > 2 ? 9.5 : 10.5) + 'px' : ''));
        });
      });
      h += '</div>';
    }
    return h + '</div></div>';
  }
  // せまい画面・22時より前：30分ごとの行に積む
  function table(cs, days, always) {
    var rows = {};
    cs.forEach(function (c) { if (days.indexOf(c.wd) >= 0) { var r = Math.floor(c.m / (always ? 60 : 30)) * (always ? 60 : 30); (rows[r] = rows[r] || []).push(c); } });
    var ks = Object.keys(rows).map(Number).sort(function (a, b) { return a - b; });
    if (!ks.length) return '';
    return '<div class="gwrap"><table class="hg-tb"><thead><tr><th class="t">時間</th>' + days.map(function (d) { return '<th class="' + cls(d) + '">' + WD[d] + '曜</th>'; }).join('') + '</tr></thead><tbody>' + ks.map(function (k) {
      return '<tr><th class="t">' + (always ? Math.floor(k / 60) + '時' : hm(k)) + '</th>' + days.map(function (d) { return '<td>' + rows[k].filter(function (c) { return c.wd === d; }).map(function (c) { return cell(c, '', always); }).join('') + '</td>'; }).join('') + '</tr>';
    }).join('') + '</tbody></table></div>';
  }
  function panel(w) {
    var p = document.getElementById('hg-panel'), a = auto(w), cur = pref[w.id] || 'auto', tv = w.tv[0];
    function b(k, t) { return '<button type="button" data-k="' + k + '"' + ' class="pbtn' + (cur === k ? ' on' : '') + '">' + t + '</button>'; }
    p.innerHTML = '<b>' + esc(w.t) + '</b><p>U-NEXTは' + gapText(tv.d) + (tv.guess ? '（曜日からの推定）' : '') + '</p><div>' + b('auto', '自動（' + (a === 'un' ? 'U-NEXT' : '地上波') + '）') + b('tv', esc(tv.ch) + ' ' + at(tv)) + b('un', 'U-NEXT ' + at(w.un)) + b('', '閉じる') + '</div>';
    p.hidden = false;
    Array.prototype.forEach.call(p.querySelectorAll('button'), function (x) {
      x.onclick = function () { var k = x.dataset.k; if (k) { if (k === 'auto') delete pref[w.id]; else pref[w.id] = k; set('hs_pref', pref); } draw(); };
    });
  }
  function draw() {
    if (mode !== 'mix') edit = false;
    var cs = cells(), eve = cs.filter(function (c) { return c.m >= EVE; }), day = cs.filter(function (c) { return c.m < EVE; });
    var wide = window.innerWidth >= 900, A = [0, 1, 2, 3], B = [4, 5, 6], all = A.concat(B);
    var chs = {}; cs.forEach(function (c) { chs[c.k === 'un' ? 'U-NEXT' : c.w.tv[0].ch] = 1; });
    var h = '<div class="dbar"><div class="seg">' + [['mix', '組み合わせ'], ['tv', '地上波'], ['un', 'U-NEXT']].map(function (t) { return '<button type="button" data-m="' + t[0] + '"' + (mode === t[0] ? ' class="on"' : '') + '>' + t[1] + '</button>'; }).join('') + '</div>' +
      '<div class="dday">' + data.cour[0] + '年' + '冬春夏秋'[data.cour[1] - 1] + '・<b>' + cs.length + '</b>作品・' + data.generated.slice(5).replace('-', '/').replace('T', ' ') + ' 取得</div>' +
      (mode === 'mix' ? '<div class="dbtn">' + (edit && Object.keys(pref).length ? '<button type="button" class="pbtn" id="hg-reset">全部を自動に戻す</button>' : '') + '<button type="button" class="pbtn' + (edit ? ' act' : '') + '" id="hg-edit">' + (edit ? '変更を終える' : '優先を変える') + '</button></div>' : '') + '</div>' +
      '<div class="hg-leg">' + ['TOKYO MX', 'テレビ東京', '日本テレビ', 'TBS', 'フジテレビ', 'テレビ朝日', 'NHK総合', 'NHK Eテレ', 'U-NEXT'].filter(function (c) { return chs[c]; }).map(function (c) { return '<span class="hgc-' + CH[c] + '">' + c + '</span>'; }).join('') + '</div>' +
      '<p class="hs-note">' + (edit ? '作品を押すと、地上波とU-NEXTのどちらで表に載せるかを選べます。色の薄い作品は片方しかありません。' : mode === 'tv' ? '関東の地上波。複数の局で放送する作品は、いちばん早い局です。' : (mode === 'mix' ? '作品ごとに早いほうを載せています（同時ならU-NEXT）。' : '') + 'U-NEXTの枠を押すと最新話の再生ページが開きます。') + '</p>';
    h += wide ? timeline(eve) : table(eve, A) + table(eve, B);
    if (day.length) h += '<h3>22時より前</h3>' + (wide ? table(day, all, true) : table(day, A, true) + table(day, B, true));
    var nt = data.works.filter(function (w) { return w.un && w.un.m == null && mode !== 'tv'; });
    if (nt.length) h += '<p class="hs-note">U-NEXTの更新時刻が作品ページに出ていない作品：' + nt.map(function (w) { return '<a href="' + link(w.un) + '" target="_blank" rel="noopener">' + esc(w.t) + '</a>' + (w.un.wd != null ? '（' + WD[w.un.wd] + '曜更新）' : ''); }).join('、') + '</p>';
    root.innerHTML = h + '<div id="hg-panel" hidden></div>';
    Array.prototype.forEach.call(root.querySelectorAll('.seg button'), function (b) { b.onclick = function () { mode = b.dataset.m; set('hs_grid', mode); draw(); }; });
    var e = document.getElementById('hg-edit'), r = document.getElementById('hg-reset');
    if (e) e.onclick = function () { edit = !edit; draw(); };
    if (r) r.onclick = function () { pref = {}; set('hs_pref', pref); draw(); };
    Array.prototype.forEach.call(root.querySelectorAll('button[data-id]'), function (b) { b.onclick = function () { panel(data.works.filter(function (w) { return w.id === b.dataset.id; })[0]); }; });
  }
  var last = window.innerWidth >= 900;
  window.addEventListener('resize', function () { var n = window.innerWidth >= 900; if (n !== last) { last = n; if (root && root.querySelector('.dbar')) draw(); } });
  return { render: function (el, d) { root = el; data = d; draw(); } };
})();
