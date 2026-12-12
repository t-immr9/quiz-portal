/* なぜ学ぶ？数学のつながり — 図の共通部品(window.MF)
   - MF.S     : SVG の部品(線・曲線・点・文字・名前・弧)
   - MF.plot  : 数の範囲を画面の位置に直す
   - MF.axes  : 軸。目盛りの数値を必ず描く(目盛りを渡さないとエラーになる)
   - MF.endLabels : 線の右はしに、重ならないように名前を並べる
   - MF.fig   : スライダー・再生ボタン・段階ボタンを図につなぐ
   - MF.math  : 本文の \( \) と \[ \] を KaTeX で表示する
   再生は、生徒がボタンを押したときだけ始まる。ページから再生を始める方法は、わざと用意していない。
   「動きを減らす」設定(prefers-reduced-motion)の端末では、再生ボタンは「1段ずつ進む」ボタンになる。 */
(function () {
  'use strict';

  var RM = window.matchMedia('(prefers-reduced-motion: reduce)');
  var r2 = function (v) { return Math.round(v * 100) / 100; };
  var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var col = function (c) { return c.charAt(0) === '#' ? c : 'var(--' + c + ')'; };

  /* 数を文字にする(マイナスは「−」、-0 は 0) */
  function num(v, n) {
    if (n === undefined) n = 2;
    var s = v.toFixed(n);
    if (/^-0(\.0+)?$/.test(s)) s = s.slice(1);
    return s.replace(/^-/, '−');
  }
  function tickText(v) { return num(v, 6).replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, ''); }
  /* 0〜max に目盛りを n 本くらい打つときの、きりのよい間隔(1・2・5 × 10 の何乗) */
  function nice(max, n) {
    var raw = max / (n || 4), p = Math.pow(10, Math.floor(Math.log10(raw))), m = raw / p;
    return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p;
  }

  /* ---------- SVG の部品 ---------- */
  var S = {
    line: function (x1, y1, x2, y2, c, w, ex) {
      return '<line x1="' + r2(x1) + '" y1="' + r2(y1) + '" x2="' + r2(x2) + '" y2="' + r2(y2) + '" stroke="' + col(c || 'fg') + '" stroke-width="' + (w || 2) + '" stroke-linecap="round" ' + (ex || '') + '/>';
    },
    path: function (d, c, w, ex) {
      return '<path d="' + d + '" fill="none" stroke="' + col(c || 'fg') + '" stroke-width="' + (w || 2.5) + '" stroke-linejoin="round" stroke-linecap="round" ' + (ex || '') + '/>';
    },
    dot: function (x, y, r, c) { return '<circle cx="' + r2(x) + '" cy="' + r2(y) + '" r="' + r + '" fill="' + col(c || 'fg') + '"/>'; },
    ring: function (x, y, r, c, w, ex) {
      return '<circle cx="' + r2(x) + '" cy="' + r2(y) + '" r="' + r2(r) + '" fill="none" stroke="' + col(c || 'mut') + '" stroke-width="' + (w || 1.5) + '" ' + (ex || '') + '/>';
    },
    rect: function (x, y, w, h, c, ex) {
      return '<rect x="' + r2(x) + '" y="' + r2(y) + '" width="' + r2(Math.max(0, w)) + '" height="' + r2(h) + '" fill="' + col(c || 'fg') + '" ' + (ex || '') + '/>';
    },
    /* ふつうの文字 */
    text: function (x, y, s, c, a, ex) {
      return '<text x="' + r2(x) + '" y="' + r2(y) + '" text-anchor="' + (a || 'start') + '" style="fill:' + col(c || 'fg') + '" ' + (ex || '') + '>' + esc(s) + '</text>';
    },
    /* 部品の名前(太字・まわりを背景色でふちどり。線と重なっても読める)。rot を渡すと、その角度(度)だけ回す */
    label: function (x, y, s, c, a, rot) {
      return '<text class="lb" x="' + r2(x) + '" y="' + r2(y) + '" text-anchor="' + (a || 'start') + '" style="fill:' + col(c || 'fg') + '"'
        + (rot ? ' transform="rotate(' + r2(rot) + ' ' + r2(x) + ' ' + r2(y) + ')"' : '') + '>' + esc(s) + '</text>';
    },
    /* 円弧(角は数学の向き:反時計回り、ラジアン) */
    arc: function (cx, cy, r, t0, t1, c, w, ex) {
      var d = t1 - t0;
      if (Math.abs(d) < 1e-6) return '';
      if (Math.abs(d) >= 2 * Math.PI - 1e-4) d = (d > 0 ? 1 : -1) * (2 * Math.PI - 1e-4);
      var x0 = cx + r * Math.cos(t0), y0 = cy - r * Math.sin(t0), x1 = cx + r * Math.cos(t0 + d), y1 = cy - r * Math.sin(t0 + d);
      return S.path('M' + r2(x0) + ' ' + r2(y0) + 'A' + r2(r) + ' ' + r2(r) + ' 0 ' + (Math.abs(d) > Math.PI ? 1 : 0) + ' ' + (d > 0 ? 0 : 1) + ' ' + r2(x1) + ' ' + r2(y1), c, w, ex);
    },
    /* [[x,y],…](画面の位置)を折れ線の d にする */
    pts: function (list) {
      return list.map(function (p, i) { return (i ? 'L' : 'M') + r2(p[0]) + ' ' + r2(p[1]); }).join('');
    },
    /* 関数 f を a〜b で n 等分して、plot P の上の曲線の d にする(計算した値だけを結ぶ) */
    fn: function (f, a, b, n, P) {
      var d = '', on = false;
      for (var i = 0; i <= n; i++) {
        var x = a + (b - a) * i / n, y = f(x);
        if (isFinite(y)) { d += (on ? 'L' : 'M') + r2(P.X(x)) + ' ' + r2(P.Y(y)); on = true; } else on = false;
      }
      return d;
    }
  };

  /* ---------- 座標 ---------- */
  /* o = { x:[左の値,右の値], y:[下の値,上の値], box:[左,上,幅,高さ](画面の位置) } */
  function plot(o) {
    var x0 = o.x[0], x1 = o.x[1], y0 = o.y[0], y1 = o.y[1], b = o.box;
    return {
      x: o.x, y: o.y, box: b,
      X: function (v) { return b[0] + (v - x0) / (x1 - x0) * b[2]; },
      Y: function (v) { return b[1] + (y1 - v) / (y1 - y0) * b[3]; }
    };
  }

  /* ---------- 軸(目盛りの数値は必ず描く) ----------
     o.x / o.y : { ticks:[値 または [値,'文字']] } か { step:間隔 }。false なら、その軸は描かない。
     o.origin  : 両方の軸が 0 で交わるとき、原点に書く文字('O' など)。null なら 0 を各軸に書く。
     o.xLabels : 'bottom' なら、横軸の数値を図の下のはしに並べる(目盛りの線は軸の上と下のはしの両方)。
     o.xName / o.yName : 軸の名前 */
  function ticksOf(ax, rng, name) {
    var t = ax.ticks;
    if (!t && ax.step) {
      t = [];
      for (var v = Math.ceil(rng[0] / ax.step - 1e-9); v * ax.step <= rng[1] + 1e-9; v++) t.push(v * ax.step);
    }
    if (!t || !t.length) throw new Error('MF.axes: ' + name + ' 軸の目盛りの数値がありません(ticks か step を書く)');
    return t.map(function (v) { return Array.isArray(v) ? v : [v, tickText(v)]; });
  }
  function axes(P, o) {
    var s = '', hasX = o.x !== false, hasY = o.y !== false;
    var xs = hasX ? ticksOf(o.x || {}, P.x, '横') : [];
    var ys = hasY ? ticksOf(o.y || {}, P.y, '縦') : [];
    var cl = function (v, a, b) { return Math.min(Math.max(v, Math.min(a, b)), Math.max(a, b)); };
    var yAt = o.yAt !== undefined ? o.yAt : cl(0, P.y[0], P.y[1]);   // 横軸を引く高さ(値)
    var xAt = o.xAt !== undefined ? o.xAt : cl(0, P.x[0], P.x[1]);   // 縦軸を引く位置(値)
    var crossO = hasX && hasY && xAt === 0 && yAt === 0 && o.origin != null;
    var X = P.X, Y = P.Y, ay = Y(yAt), ax = X(xAt);
    /* 横軸の数値を書く高さ。波のグラフは xLabels:'bottom' にすると、曲線と重ならないように図の下に並べる */
    var ly = o.xLabels === 'bottom' ? Y(P.y[0]) + 15 : ay + 16;
    if (hasX) {
      s += S.line(X(P.x[0]), ay, X(P.x[1]), ay, 'mut', 1.2);
      xs.forEach(function (t) {
        if (crossO && Math.abs(t[0]) < 1e-12) return;
        s += S.line(X(t[0]), ay - 3, X(t[0]), ay + 3, 'mut', 1.2);
        if (o.xLabels === 'bottom') s += S.line(X(t[0]), Y(P.y[0]), X(t[0]), Y(P.y[0]) + 3, 'mut', 1.2);
        s += '<text class="tk" x="' + r2(X(t[0])) + '" y="' + r2(ly) + '" text-anchor="middle">' + esc(t[1]) + '</text>';
      });
      if (o.xName) s += S.label(X(P.x[1]), ay - 7, o.xName, 'mut', 'end');
    }
    if (hasY) {
      s += S.line(ax, Y(P.y[0]), ax, Y(P.y[1]), 'mut', 1.2);
      ys.forEach(function (t) {
        if (crossO && Math.abs(t[0]) < 1e-12) return;
        s += S.line(ax - 3, Y(t[0]), ax + 3, Y(t[0]), 'mut', 1.2);
        s += '<text class="tk" x="' + r2(ax - 8) + '" y="' + r2(Y(t[0]) + 4) + '" text-anchor="end">' + esc(t[1]) + '</text>';
      });
      if (o.yName) s += S.label(ax + 6, Y(P.y[1]) + 10, o.yName, 'mut', 'start');
    }
    if (crossO) s += '<text class="tk" x="' + r2(ax - 5) + '" y="' + r2(ay + 15) + '" text-anchor="end">' + esc(o.origin) + '</text>';
    return s;
  }

  /* ---------- 線の右はしの名前(重ならないように上下にずらす) ----------
     items = [{ y:線の高さ(画面), text, c }] */
  function endLabels(items, x, o) {
    o = o || {};
    var gap = o.gap || 15, top = o.top !== undefined ? o.top : -1e9, bottom = o.bottom !== undefined ? o.bottom : 1e9;
    var L = items.map(function (it) { return { y: it.y + 4, text: it.text, c: it.c }; }).sort(function (a, b) { return a.y - b.y; });
    for (var i = 1; i < L.length; i++) if (L[i].y - L[i - 1].y < gap) L[i].y = L[i - 1].y + gap;
    var over = L.length ? L[L.length - 1].y - bottom : 0;
    if (over > 0) L.forEach(function (l) { l.y -= over; });
    for (var j = L.length - 2; j >= 0; j--) if (L[j + 1].y - L[j].y < gap) L[j].y = L[j + 1].y - gap;
    if (L.length && L[0].y < top) { var d = top - L[0].y; L.forEach(function (l) { l.y += d; }); }
    return L.map(function (l) { return S.label(x, l.y, l.text, l.c, 'start'); }).join('');
  }

  /* ---------- 再生のくり返し(再生中の図があるときだけ動く) ---------- */
  var live = [], raf = 0, last = 0;
  function frame(t) {
    var dt = Math.max(0, Math.min((t - last) / 1000, 0.1));
    last = t;
    live.slice().forEach(function (F) { F._advance(dt); });
    raf = live.length ? requestAnimationFrame(frame) : 0;
  }
  function wake() { if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); } }

  /* ---------- 図をつなぐ ----------
     o.params : { 名前: { input:'スライダーのid' } か { value, min, max }(スライダーのない値) , onInput(F) }
     o.play   : { param, button:'ボタンのid', speed:1秒あたりの増え方, loop:true/false, cyclic:true(角度など),
                 label, rmLabel, rmStep:1段の幅 または rmStops:[止まる値…], onRestart(F) }
     o.steps  : { labels:['① …','② …'], start:1 }  図の中の .steps にボタンを作る
     o.draw(F): { svg:'…', out:'…' } を返す。F.p に値、F.step に今の段階が入っている */
  function fig(id, o) {
    if ('autoplay' in o) throw new Error('MF.fig: 自動再生は使えません(再生は生徒がボタンを押したときだけ)');
    var root = document.getElementById(id);
    if (!root) throw new Error('MF.fig: #' + id + ' がありません');
    var svg = root.querySelector('svg'), out = root.querySelector('.ro');
    var params = o.params || {}, pl = o.play, btn = null, min = 0, max = 1;
    var F = { root: root, p: {}, step: 0, playing: false };

    function draw() {
      var r = o.draw(F);
      svg.innerHTML = r.svg;
      if (out) out.innerHTML = r.out || '';
      if (btn) syncPlay();
    }
    F.draw = draw;
    F.set = function (k, v) {
      F.p[k] = v;
      var d = params[k];
      if (d && d.el) d.el.value = v;
    };

    Object.keys(params).forEach(function (k) {
      var d = params[k];
      if (d.input) {
        d.el = document.getElementById(d.input);
        if (!d.el) throw new Error('MF.fig: #' + d.input + ' がありません');
        F.p[k] = +d.el.value;
        d.el.addEventListener('input', function () {
          F.p[k] = +d.el.value;
          if (d.onInput) d.onInput(F);
          draw();
        });
      } else F.p[k] = d.value;
    });

    /* 段階ボタン */
    if (o.steps) {
      var box = root.querySelector('.steps');
      if (!box) throw new Error('MF.fig: #' + id + ' に .steps がありません');
      F.step = o.steps.start || 1;
      var sb = o.steps.labels.map(function (lab, i) {
        var b = document.createElement('button');
        b.type = 'button';
        b.textContent = lab;
        b.addEventListener('click', function () { F.step = i + 1; syncSteps(); draw(); });
        box.appendChild(b);
        return b;
      });
      var syncSteps = function () { sb.forEach(function (b, i) { b.setAttribute('aria-pressed', String(i + 1 === F.step)); }); };
      syncSteps();
    }

    /* 再生ボタン */
    function syncPlay() {
      var lab;
      if (F.playing) lab = '⏸ 止める';
      else if (RM.matches) lab = pl.rmLabel || '▶ 1段ずつ進む';
      else if (!pl.loop && F.p[pl.param] >= max - 1e-9) lab = '↺ もう一度';
      else lab = pl.label || '▶ 再生';
      btn.textContent = lab;
      btn.setAttribute('aria-pressed', String(F.playing));
    }
    function stop() {
      F.playing = false;
      var i = live.indexOf(F);
      if (i >= 0) live.splice(i, 1);
      syncPlay();
    }
    function start() {
      if (!pl.loop && F.p[pl.param] >= max - 1e-9) {
        F.set(pl.param, min);
        if (pl.onRestart) pl.onRestart(F);
      }
      F.playing = true;
      if (live.indexOf(F) < 0) live.push(F);
      wake();
      draw();
    }
    function stepOnce() {
      var v = F.p[pl.param];
      if (pl.rmStops) {
        var next = pl.rmStops.filter(function (s) { return s > v + 1e-9; })[0];
        if (next === undefined) { next = min; if (pl.onRestart) pl.onRestart(F); }
        v = next;
      } else {
        v += pl.rmStep || (max - min) / 12;
        /* 角度のように「最後＝最初」の値(cyclic)は1周分もどす。本数のような値は最初にもどす */
        if (v > max + 1e-9) v = pl.cyclic ? v - (max - min) : min;
        if (v > max) v = max;
      }
      F.set(pl.param, v);
      draw();
    }
    if (pl) {
      btn = document.getElementById(pl.button);
      if (!btn) throw new Error('MF.fig: #' + pl.button + ' がありません');
      var pd = params[pl.param];
      min = pd.min !== undefined ? pd.min : +pd.el.min;
      max = pd.max !== undefined ? pd.max : +pd.el.max;
      F._advance = function (dt) {
        var v = F.p[pl.param] + pl.speed * dt;
        if (v >= max) {
          if (pl.loop) v = min + (v - max) % (max - min);
          else { F.set(pl.param, max); stop(); draw(); return; }
        }
        F.set(pl.param, v);
        draw();
      };
      btn.addEventListener('click', function () {
        if (RM.matches) { if (F.playing) stop(); stepOnce(); return; }
        if (F.playing) stop(); else start();
      });
      var onRM = function () { if (RM.matches && F.playing) stop(); syncPlay(); };
      if (RM.addEventListener) RM.addEventListener('change', onRM); else if (RM.addListener) RM.addListener(onRM);
      /* 図が画面の外に出たら止める */
      if ('IntersectionObserver' in window) {
        new IntersectionObserver(function (es) {
          es.forEach(function (e) { if (!e.isIntersecting && F.playing) stop(); });
        }).observe(root);
      }
    }

    draw();
    return F;
  }

  /* ---------- 式(KaTeX。vendor/katex/ のものを使う) ---------- */
  function math(el) {
    if (typeof window.renderMathInElement !== 'function') return;
    window.renderMathInElement(el || document.body, {
      delimiters: [{ left: '\\[', right: '\\]', display: true }, { left: '\\(', right: '\\)', display: false }],
      ignoredTags: ['script', 'noscript', 'style', 'textarea', 'pre', 'code', 'svg'],
      throwOnError: false
    });
  }

  window.MF = { S: S, plot: plot, axes: axes, endLabels: endLabels, fig: fig, math: math, num: num, nice: nice, RM: RM };
})();
