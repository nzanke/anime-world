// 略称は content/haishin_names.json（鍵は記事を足すページと共通の gh-token）
// 放送枠の表：地上波／配信サービスごと／組み合わせ（作品ごとに早いほうを1回だけ。優先は作品ごとに変えられる）
window.HSGrid = (function () {
  'use strict';
  var WD = '月火水木金土日', EVE = 21 * 60, data, root, edit = false, msg = '';
  var CH = { 'TOKYO MX': 'mx', 'テレビ東京': 'tx', '日本テレビ': 'ntv', 'TBS': 'tbs', 'フジテレビ': 'cx', 'テレビ朝日': 'ex', 'NHK総合': 'nhk', 'NHK Eテレ': 'nhk' };
  // 配信サービス。組み合わせで同時刻のときは、この並びの順に優先する（その次が地上波）
  var SV = { un: ['U-NEXT', 'U-NEXT'], da: ['dアニメストア', 'dアニメ'], pv: ['Prime Video', 'アマプラ'], nf: ['Netflix', 'ネトフリ'] }, SK = ['un', 'da', 'pv', 'nf'];
  var SHORT = { 'TOKYO MX': 'MX', 'テレビ東京': 'テレ東', '日本テレビ': '日テレ', 'フジテレビ': 'フジ', 'テレビ朝日': 'テレ朝', 'NHK総合': 'NHK', 'NHK Eテレ': 'Eテレ' };
  var get = function (k, d) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } };
  var set = function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  var cours = [], onCour, sel = [], only = get('hs_only', false), mode = get('hs_grid', 'mix'), pref = get('hs_pref', {});
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function hm(m) { return Math.floor(m / 60) + ':' + ('0' + m % 60).slice(-2); }
  function at(x) { return WD[x.wd] + ' ' + hm(x.m); }
  function now() { return new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 16); }
  // その作品の見られる手段：tv＝いちばん早い局、ほかは配信サービス。d は地上波との差（分）
  function opt(w, k) {
    if (k === 'tv') return w.tv[0] || null;
    var x = k === 'un' ? w.un : (w.sv || {})[k];
    return x && x.m != null ? x : null;
  }
  function opts(w) { return SK.concat('tv').filter(function (k) { return opt(w, k); }); }
  function auto(w) {
    var D = function (k) { return k === 'tv' ? 0 : opt(w, k).d || 0; };
    return opts(w).reduce(function (a, k) { return a === null || D(k) < D(a) ? k : a; }, null);
  }
  function pick(w) { return pref[w.id] && opt(w, pref[w.id]) ? pref[w.id] : auto(w); }
  function kname(w, k) { return k === 'tv' ? w.tv[0].ch : SV[k][0]; }
  // 最新話の再生ページ。取得のあとに次の話の時刻を過ぎていたら、古い話を開かないよう作品ページにする
  function passed(u) {
    if (u.next) return u.next <= now();
    if (u.m == null) return false;
    var g = new Date(data.generated + ':00Z'), x = new Date(Date.UTC(g.getUTCFullYear(), g.getUTCMonth(), g.getUTCDate() - 1, 0, u.m));
    for (var i = 0; i < 10; i++, x = new Date(+x + 864e5)) if ((new Date(+x - 4 * 3600e3).getUTCDay() + 6) % 7 === u.wd && x > g) return x.toISOString().slice(0, 16) <= now();
    return false;
  }
  // 再生・作品ページへのリンク。Prime Video と Netflix は作品ページ、番号がわからない作品は題名での検索画面
  function link(w, k) {
    var x = k === 'un' ? w.un : w.sv[k], fresh = x.ed && !passed(x), id = (w.l || {})[k] || x.id;
    var word = encodeURIComponent(w.t.replace(/[（(【].*$|\s*(?:Season|第)\s*\d.*$|\s*\dnd Season.*$/i, '').trim() || w.t);
    if (k === 'un') return 'https://video.unext.jp/' + (fresh ? 'play/' + x.sid + '/' + x.ed : 'title/' + x.sid);
    if (k === 'da') return 'https://animestore.docomo.ne.jp/animestore/' + (!x.id ? 'sch_pc?searchKey=' + word : !fresh ? 'ci_pc?workId=' + x.id : /iPhone|iPad|Android/.test(navigator.userAgent) ? 'cd?partId=' + x.ed : 'sc_d_pc?partId=' + x.ed);
    if (k === 'pv') return id ? 'https://www.amazon.co.jp/gp/video/detail/' + id + '/' : 'https://www.amazon.co.jp/s?i=instant-video&k=' + word;
    return id ? 'https://www.netflix.com/title/' + id : 'https://www.netflix.com/search?q=' + word;
  }
  // 置く位置は15分きざみの近いほうにそろえる（24:26→24:30、25:05→25:00）。実際の時刻は「編集」で番組を押すと出る
  function cells() {
    var out = [];
    data.works.forEach(function (w) {
      if (only && sel.length && sel.indexOf(w.s) < 0) return;      // 「作品を選ぶ」で選んだ作品だけ
      var k = mode === 'mix' ? pick(w) : mode, x = k && opt(w, k);
      if (x) out.push({ w: w, k: k, wd: x.wd, m: x.m, s: Math.round(x.m / 15) * 15, c: k === 'tv' ? CH[x.ch] : k, fix: mode === 'mix' && k !== auto(w) });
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
    SK.forEach(function (k) { var x = opt(w, k); if (x) l.push(SV[k][0] + ' ' + at(x) + (w.tv.length ? '（' + gapText(x.d || 0) + '）' : '')); });
    return l.join('\n');
  }
  function cell(c, style) {
    var t = '<span' + (/\n/.test(c.w.n) ? ' class="br"' : '') + '>' + esc(c.w.n || c.w.t) + '</span>';
    var a = ' class="hg-c hgc-' + c.c + (c.one ? ' one' : '') + (edit && c.fix ? ' fix' : '') + '" title="' + esc(tip(c)) + '"' + (style ? ' style="' + style + '"' : '');
    if (edit) return '<button type="button" data-id="' + c.w.id + '"' + a + '>' + t + '</button>';
    return c.k !== 'tv' ? '<a href="' + link(c.w, c.k) + '" target="_blank" rel="noopener"' + a + '>' + t + '</a>' : '<div' + a + '>' + t + '</div>';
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
  var names = {}, mine = get('hs_names', { e: {}, at: 0 }); mine.l = mine.l || {};       // at：保存した時刻（0＝まだ保存していない分がある）
  function touched() { var o = {}; Object.keys(mine.e).concat(Object.keys(mine.l)).forEach(function (k) { o[k] = 1; }); return Object.keys(o); }
  function unsaved() { return mine.at ? 0 : touched().length; }
  function applyNames() {
    // 保存して30分たてば公開側に反映済みなので、手元の控えは捨てる
    if (mine.at && Date.now() - mine.at > 18e5) { mine = { e: {}, l: {}, at: 0 }; set('hs_names', mine); }
    data.works.forEach(function (w) { var v = w.id in mine.e ? mine.e[w.id] : (names[w.id] || {})['略称']; w.n = v || ''; w.l = mine.l[w.id] || (names[w.id] || {})['リンク'] || {}; });
  }
  function rename(w, v) {
    // 改行は表でもその位置で改行する。空の行と行の端の空白は落とす
    v = v.split(/\r?\n/).map(function (x) { return x.trim(); }).filter(Boolean).join('\n'); if (v === w.t) v = '';
    if (v === (w.n || '')) return;
    if (mine.at) mine.at = 0;
    mine.e[w.id] = v; set('hs_names', mine); applyNames();
  }
  // 貼られたURLから作品の番号だけを取り出す。空は「決めない」、読めないものは null
  function parseLink(k, v) {
    v = v.trim(); if (!v) return '';
    var m = k === 'pv' ? v.match(/(?:video\/detail|dp|detail)\/([A-Z0-9][\w.]{9,})/i) : v.match(/netflix\.com\/.*?(?:title|watch)\/(\d+)|jbv=(\d+)/);
    return m ? m[1] || m[2] : null;
  }
  function relink(w, vals) {
    var l = {}; Object.keys(w.l).forEach(function (k) { l[k] = w.l[k]; });
    Object.keys(vals).forEach(function (k) { if (vals[k]) l[k] = vals[k]; else delete l[k]; });
    if (JSON.stringify(l) === JSON.stringify(w.l)) return;
    if (mine.at) mine.at = 0;
    mine.l[w.id] = l; set('hs_names', mine); applyNames();
  }
  function token() { try { return localStorage.getItem('gh-token') || ''; } catch (e) { return ''; } }
  function b64(t) { var b = new TextEncoder().encode(t), s = ''; b.forEach(function (x) { s += String.fromCharCode(x); }); return btoa(s); }
  function unb64(t) { return new TextDecoder().decode(Uint8Array.from(atob(t.replace(/\s/g, '')), function (c) { return c.charCodeAt(0); })); }
  function save() {
    var H = { Authorization: 'Bearer ' + token(), Accept: 'application/vnd.github+json' }, sent = JSON.stringify([mine.e, mine.l]);
    msg = '変更を保存しています…'; draw();
    function ok(r) { if (!r.ok) { var e = new Error(r.status); e.s = r.status; throw e; } return r.json(); }
    function go(again) {
      return fetch(API + '?ref=main&t=' + Date.now(), { headers: H, cache: 'no-store' }).then(ok).then(function (j) {
        var o = JSON.parse(unb64(j.content)), S = JSON.parse(sent), ids = touched(), who = { name: 'nzanke', email: 'nzanke@users.noreply.github.com' };
        ids.forEach(function (id) {
          var w = data.works.filter(function (x) { return x.id === id; })[0], a = o[id] || {};
          var n = id in S[0] ? S[0][id] : a['略称'], l = id in S[1] ? S[1][id] : a['リンク'], x = { '題名': w ? w.t : a['題名'] };
          if (n) x['略称'] = n;
          if (l && Object.keys(l).length) x['リンク'] = l;
          if (n || x['リンク']) o[id] = x; else delete o[id];
        });
        return fetch(API, { method: 'PUT', headers: H, body: JSON.stringify({ message: '放送枠の表の題名・リンクを変更（' + ids.length + '件）', content: b64(JSON.stringify(o, null, 1) + '\n'), sha: j.sha, branch: 'main', committer: who, author: who }) }).then(ok);
      }).catch(function (e) { if (e.s === 409 && !again) return go(true); throw e; });
    }
    go().then(function () {
      if (JSON.stringify([mine.e, mine.l]) === sent) { mine.at = Date.now(); set('hs_names', mine); }
      msg = '変更を保存しました（ほかの端末には数分で反映）'; draw();
    }, function (e) {
      msg = '変更を保存できませんでした（' + (e.s === 401 ? '鍵が無効か期限切れです' : e.s === 403 || e.s === 404 ? '鍵にこのサイトへの書き込み権限がありません' : e.message) + '）。このブラウザには残っています'; draw();
      if (e.s === 401 || e.s === 403 || e.s === 404) keyPanel();
    });
  }
  function keyPanel() {
    var p = document.getElementById('hg-panel');
    p.innerHTML = '<b>GitHubの鍵</b><p>題名やリンクの変更をほかの端末でも使えるように、サイトのデータへ書き込むための鍵です。記事を足すページと同じ鍵で、このブラウザだけに保存します。</p>' +
      '<form><input class="vh" type="text" name="username" autocomplete="username" value="anime-world" tabindex="-1" aria-hidden="true"><input id="hg-key" name="password" type="password" autocomplete="current-password" placeholder="鍵を貼り付け"><button class="pbtn on">保存</button><button type="button" class="pbtn">あとで</button></form>';
    p.hidden = false;
    p.querySelector('form').onsubmit = function (e) { e.preventDefault(); var v = document.getElementById('hg-key').value.trim(); if (!v) return; try { localStorage.setItem('gh-token', v); } catch (x) {} save(); };
    p.querySelector('button[type=button]').onclick = function () { p.hidden = true; };
  }
  function panel(w) {
    var p = document.getElementById('hg-panel'), cur = pref[w.id] && opt(w, pref[w.id]) ? pref[w.id] : 'auto', O = opts(w), a = auto(w);
    function b(k, t) { return '<button type="button" data-k="' + k + '"' + ' class="pbtn' + (cur === k ? ' on' : '') + '">' + t + '</button>'; }
    var L = ['pv', 'nf'].filter(function (k) { return (w.sv || {})[k]; }), url = { pv: 'https://www.amazon.co.jp/gp/video/detail/', nf: 'https://www.netflix.com/title/' };
    p.innerHTML = '<b>' + esc(w.t) + '</b><form><textarea id="hg-name" rows="3" aria-label="表に出す題名" placeholder="空なら正式な題名">' + esc(w.n || w.t) + '</textarea><button class="pbtn on">決定</button><button type="button" class="pbtn" data-k="">閉じる</button></form>' +
      '<p>改行した位置で、表でも改行します。空にすると正式な題名に戻ります。</p>' +
      (mode === 'mix' && O.length > 1 ? '<p>どれで表に載せるか' + (w.tv.length ? '' : '（地上波なし）') + '</p><div>' + b('auto', '自動（' + esc(kname(w, a)) + '）') + O.slice().reverse().map(function (k) {
        var x = opt(w, k), g = k === 'tv' || !w.tv.length ? '' : gapText(x.d || 0).replace('地上波より', '').replace('地上波と', '') + (x.guess ? '・推定' : '');
        return b(k, esc(kname(w, k)) + ' ' + at(x) + (g ? '<small>' + g + '</small>' : ''));
      }).join('') + '</div>' : '<p>' + O.map(function (k) { return esc(kname(w, k)) + ' ' + at(opt(w, k)); }).join('　') + '</p>') +
      L.map(function (k) { var id = w.l[k] || w.sv[k].id; return '<label>' + SV[k][0] + 'の作品ページ<input type="url" data-l="' + k + '" placeholder="URLを貼ると、この作品のリンクを固定" value="' + (id ? url[k] + id : '') + '"></label>'; }).join('') + '<p id="hg-err"></p>';
    p.hidden = false;
    // 題名とリンクを取り込む。リンクが読めなければ知らせて止める
    function take() {
      var v = {}, bad = '';
      Array.prototype.forEach.call(p.querySelectorAll('input[data-l]'), function (i) {
        var k = i.dataset.l, x = parseLink(k, i.value);
        if (x === null) bad = SV[k][0]; else v[k] = x === w.sv[k].id ? '' : x;
      });
      if (bad) { document.getElementById('hg-err').textContent = bad + 'の作品ページのURLとして読めません。'; return false; }
      relink(w, v); rename(w, document.getElementById('hg-name').value); return true;
    }
    p.querySelector('form').onsubmit = function (e) { e.preventDefault(); if (take()) draw(); };
    Array.prototype.forEach.call(p.querySelectorAll('button[data-k]'), function (x) {
      x.onclick = function () { var k = x.dataset.k; if (k) { if (!take()) return; if (k === 'auto') delete pref[w.id]; else pref[w.id] = k; set('hs_pref', pref); } draw(); };
    });
  }
  // 番組が1つの枠：余白のせいで行が増えるなら余白を縮める。最後の行だけ極端に短いときだけ、行の長さをそろえる
  function fitOne(c) {
    var s = c.firstChild, t = s.dataset.t;
    if (t) s.textContent = t;
    c.classList.remove('slim'); s.classList.remove('even');
    if (s.classList.contains('br')) { var h0 = s.offsetHeight; c.classList.add('slim'); if (s.offsetHeight === h0) c.classList.remove('slim'); return; }
    if (c.classList.contains('one')) { var h1 = s.offsetHeight; c.classList.add('slim'); if (s.offsetHeight === h1) c.classList.remove('slim'); }
    var R = document.createRange(); R.selectNodeContents(s);
    var w = {}; Array.prototype.forEach.call(R.getClientRects(), function (x) { var y = Math.round(x.top); w[y] = (w[y] || 0) + x.width; });
    var v = Object.keys(w).map(Number).sort(function (a, b) { return a - b; }).map(function (y) { return w[y]; });
    if (v.length > 1 && v[v.length - 1] < Math.max.apply(null, v) * 0.45) s.classList.add('even');
  }
  // 枠に入りきらない題名だけ、入る長さまで縮めて「…」を付ける（文字の下が欠けないよう、行の途中では切らない）
  function trim() {
    Array.prototype.forEach.call(root.querySelectorAll('.hg-c'), function (c) {
      fitOne(c);
      var s = c.firstChild, t = s.dataset.t || (s.dataset.t = s.textContent), H = c.clientHeight;
      s.textContent = t;
      if (s.offsetHeight <= H) return;
      var a = 1, b = t.length - 1;
      while (a < b) { var m = Math.ceil((a + b) / 2); s.textContent = t.slice(0, m) + '…'; if (s.offsetHeight <= H) a = m; else b = m - 1; }
      s.textContent = t.slice(0, a).replace(/[\s　]+$/, '') + '…';
    });
  }
  function courSelect(cours, key) {
    return '<select class="cour" id="hg-cour" aria-label="クール">' + cours.map(function (c) { return '<option value="' + c + '"' + (c === key ? ' selected' : '') + '>' + c.slice(0, 4) + '年' + '冬春夏秋'[+c.slice(4) - 1] + '</option>'; }).join('') + '</select>';
  }
  function draw() {
    var cs = cells(), eve = cs.filter(function (c) { return c.s >= EVE; }), day = cs.filter(function (c) { return c.s < EVE; });
    var wide = window.innerWidth >= 900, A = [0, 1, 2, 3], B = [4, 5, 6], all = A.concat(B);
    var chs = {}; cs.forEach(function (c) { chs[kname(c.w, c.k)] = 1; });
    var h = '<div class="dbar"><div class="seg">' + [['mix', '組み合わせ'], ['tv', '地上波']].concat(SK.map(function (k) { return [k, SV[k][wide ? 0 : 1]]; })).map(function (t) { return '<button type="button" data-m="' + t[0] + '"' + (mode === t[0] ? ' class="on"' : '') + '>' + t[1] + '</button>'; }).join('') + '</div>' +
      courSelect(cours, data.key) + '<div class="dday"><b>' + cs.length + '</b>作品' + (wide ? '・' + data.generated.slice(5).replace('-', '/').replace('T', ' ') + ' 取得' : '') + '</div>' +
      '<div class="dbtn">' + (sel.length && !edit ? '<button type="button" class="pbtn' + (only ? ' act' : '') + '" id="hg-only" aria-pressed="' + only + '">選んだ作品だけ</button>' : '') + (edit && mode === 'mix' && Object.keys(pref).length ? '<button type="button" class="pbtn" id="hg-reset">優先を全部自動に</button>' : '') + '<button type="button" class="pbtn' + (edit ? ' act' : '') + '" id="hg-edit">' + (edit ? '編集を終える' : '編集') + '</button></div></div>' +
      '<div class="hg-leg">' + ['TOKYO MX', 'テレビ東京', '日本テレビ', 'TBS', 'フジテレビ', 'テレビ朝日', 'NHK総合', 'NHK Eテレ'].map(function (c) { return [c, CH[c], SHORT[c] || c]; }).concat(SK.map(function (k) { return [SV[k][0], k, SV[k][1]]; })).filter(function (c) { return chs[c[0]]; }).map(function (c) { return '<span class="hgc-' + c[1] + '">' + (wide ? c[0] : c[2]) + '</span>'; }).join('') + '</div>' +
      (edit || msg || unsaved() ? '<p class="hs-note">' + (msg ? esc(msg) : edit ? '作品を押すと、題名（略称・改行）、どの手段で載せるか、作品ページのリンクを変えられます。' : '保存していない変更が' + unsaved() + '件あります。「編集」→「編集を終える」で保存します。') + '</p>' : '');
    h += wide ? timeline(eve, all, true) : timeline(eve, A) + timeline(eve, B);
    if (day.length) h += '<h3>21時より前</h3>' + (wide ? table(day, all, true) : table(day, A) + table(day, B));
    var nt = data.works.filter(function (w) { return w.un && w.un.m == null && !(only && sel.length && sel.indexOf(w.s) < 0) && (mode === 'mix' || mode === 'un'); });
    if (nt.length) h += '<details class="hs-note"><summary>U-NEXTの更新時刻が不明の' + nt.length + '作品</summary>' + nt.map(function (w) { return '<a href="' + link(w, 'un') + '" target="_blank" rel="noopener">' + esc(w.t) + '</a>' + (w.un.wd != null ? '（' + WD[w.un.wd] + '曜更新）' : ''); }).join('、') + '</details>';
    root.innerHTML = h + '<div id="hg-panel" hidden></div>';
    trim();
    if (document.fonts && document.fonts.status !== 'loaded') document.fonts.ready.then(trim);
    Array.prototype.forEach.call(root.querySelectorAll('.seg button'), function (b) { b.onclick = function () { mode = b.dataset.m; set('hs_grid', mode); draw(); }; });
    var e = document.getElementById('hg-edit'), r = document.getElementById('hg-reset');
    if (e) e.onclick = function () { edit = !edit; msg = ''; draw(); if (!edit && unsaved()) { if (token()) save(); else keyPanel(); } };
    document.getElementById('hg-cour').onchange = function () { edit = false; msg = ''; onCour(this.value); };
    var o = document.getElementById('hg-only');
    if (o) o.onclick = function () { only = !only; set('hs_only', only); draw(); };
    if (r) r.onclick = function () { pref = {}; set('hs_pref', pref); draw(); };
    Array.prototype.forEach.call(root.querySelectorAll('button[data-id]'), function (b) { b.onclick = function () { panel(data.works.filter(function (w) { return w.id === b.dataset.id; })[0]); }; });
  }
  var last = window.innerWidth >= 900;
  window.addEventListener('resize', function () { var n = window.innerWidth >= 900; if (n !== last) { last = n; if (root && root.querySelector('.seg')) draw(); } });
  function use(d, n) { data = d; names = n || {}; applyNames(); }
  // 時間割（haishin_plan.js）と共用する部品
  return { get: get, set: set, esc: esc, hm: hm, use: use, opt: opt, opts: opts, link: link, kname: kname, fit: fit, courSelect: courSelect,
    pref: function (w) { return pref[w.id] && opt(w, pref[w.id]) ? pref[w.id] : null; },
    dist: function (w, k) { return k === 'tv' ? 0 : opt(w, k).d || 0; },
    color: function (w, k) { return k === 'tv' ? CH[w.tv[0].ch] : k; },
    short: function (w, k) { return k === 'tv' ? SHORT[w.tv[0].ch] || w.tv[0].ch : SV[k][1]; },
    setOnly: function (v) { only = v; set('hs_only', v); },
    render: function (el, d, n, s, cs, f) { cours = cs; onCour = f; root = el; data = d; names = n || {}; sel = s || []; applyNames(); draw(); } };
})();
