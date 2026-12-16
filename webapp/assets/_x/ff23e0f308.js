/*
 * pc-compat.js —— 低版本 Android WebView 兼容层（固定第 1 位注入）
 *
 * 目标：让 minSdk 21 / WebView 较旧（Chrome 60~90 区间）的设备也能跑起来。
 * 原则：
 *   1) 全部 feature-detect，现代 WebView 上等于空操作（不会改变任何行为）；
 *   2) 只补「会直接抛 TypeError/冻结」的 API，不补 CSS（CSS 有 :has() 兜底块单独处理）；
 *   3) 一律 try/catch：补丁失败也不能影响启动。
 */
(function () {
  'use strict';
  var G = typeof globalThis !== 'undefined' ? globalThis : window;

  // 内置 GeckoView 不使用 Android WebView 的 JavascriptInterface。
  if (!G.PcAndroid && location.origin === 'http://127.0.0.1:49371'
      && /[?&]engine=gecko(?:&|$)/.test(location.search)) {
    function bridge(path, body) {
      fetch(path, { method: 'POST', body: String(body), credentials: 'same-origin' })
        .then(function (response) { if (!response.ok) throw new Error('壳层返回 HTTP ' + response.status); })
        .catch(function (error) {
          if (G.__pcIdle) G.__pcIdle.error('GeckoView 文件／外链', error);
          if (G.__pcUI) G.__pcUI.toast('操作失败，详见日志');
        });
    }
    G.PcAndroid = {
      saveText: function (name, text) { bridge('/__pc_save', text); },
      openUrl: function (url) { bridge('/__pc_open', url); }
    };
  }


  /* 皮卡丘限定形态皮肤：90025 完全不动，只让 90225 在
     「插画家（默认）」与「圣诞（90125 素材 + 圣诞名字）」之间切。
     必须在 app.js 任何渲染之前就位（patch-shim 的 pika-skin 段直接读这个全局）。 */
  try {
    G.__pcPikaSkin = localStorage.getItem('pc.pika.skin') === 'xmas' ? 'xmas' : '';
  } catch (e) {
    G.__pcPikaSkin = '';
  }

  /* ---------------- 原生 <select> 兜底 ----------------
     GeckoView 的 <select> 依赖宿主实现 PromptDelegate.onChoice()；我们的壳只实现了文件选择，
     所以自带内核版里「地下通道 · 起始层数」这类 <select>（还有市场排序）点了完全没反应。
     这里在最早注入层接管：拦掉 mousedown/click，用自己的底部弹层选，
     选完写回 selectedIndex 并派发 input/change —— 不依赖任何平台 API，三端一致。 */
  (function () {
    var STYLE_ID = 'pc-sel-style';
    var sheet = null;
    function ensureStyle() {
      if (document.getElementById(STYLE_ID)) return;
      var css = ''
        + '.pc-sel-mask{position:fixed;inset:0;z-index:2147483002;background:rgba(8,12,22,.55);display:flex;align-items:flex-end;justify-content:center;padding:12px}'
        + '.pc-sel-box{width:100%;max-width:420px;max-height:70vh;overflow:auto;background:#1b2440;color:#e8eefc;border:1px solid #3a4560;border-radius:14px;box-shadow:0 18px 48px rgba(0,0,0,.5);padding:6px}'
        + '.pc-sel-t{font:600 12px/1.4 system-ui,sans-serif;opacity:.62;padding:8px 10px 6px;letter-spacing:.04em}'
        + '.pc-sel-b{display:block;width:100%;text-align:left;background:transparent;border:0;border-radius:9px;color:inherit;font:600 15px/1.35 system-ui,sans-serif;padding:12px;min-height:44px}'
        + '.pc-sel-b:hover,.pc-sel-b:active{background:rgba(120,160,255,.18)}'
        + '.pc-sel-b.on{color:#ffd84a}'
        + '.pc-sel-x{display:block;width:100%;margin-top:6px;background:transparent;border:0;color:#9fb0d0;font:600 13px system-ui,sans-serif;padding:12px}';
      var s = document.createElement('style');
      s.id = STYLE_ID;
      s.appendChild(document.createTextNode(css));
      (document.head || document.documentElement).appendChild(s);
    }
    function close() {
      if (sheet && sheet.parentNode) sheet.parentNode.removeChild(sheet);
      sheet = null;
    }
    function apply(sel, idx) {
      var o = sel.options && sel.options[idx];
      if (!o) { close(); return; }
      try { o.selected = true; sel.selectedIndex = idx; } catch (e) { }
      close();
      try { sel.dispatchEvent(new Event('input', { bubbles: true })); } catch (e2) { }
      try { sel.dispatchEvent(new Event('change', { bubbles: true })); } catch (e3) { }
      try { sel.blur(); } catch (e4) { }
    }
    function open(sel) {
      ensureStyle();
      close();
      var mask = document.createElement('div');
      mask.className = 'pc-sel-mask';
      var box = document.createElement('div');
      box.className = 'pc-sel-box';
      var head = document.createElement('div');
      head.className = 'pc-sel-t';
      head.textContent = sel.getAttribute('aria-label') || sel.getAttribute('title') || '';
      if (head.textContent) box.appendChild(head);
      var opts = sel.options || [];
      for (var i = 0; i < opts.length; i++) {
        (function (idx, opt) {
          if (!opt || opt.disabled) return;
          var b = document.createElement('button');
          b.type = 'button';
          b.className = 'pc-sel-b' + (idx === sel.selectedIndex ? ' on' : '');
          b.appendChild(document.createTextNode(String(opt.label || opt.text || '').replace(/\s+/g, ' ').trim()));
          b.onclick = function (ev) { ev.preventDefault(); ev.stopPropagation(); apply(sel, idx); };
          box.appendChild(b);
        })(i, opts[i]);
      }
      var cancel = document.createElement('button');
      cancel.type = 'button';
      cancel.className = 'pc-sel-x';
      cancel.appendChild(document.createTextNode('取消'));
      cancel.onclick = function (ev) { ev.preventDefault(); close(); };
      box.appendChild(cancel);
      mask.appendChild(box);
      mask.addEventListener('mousedown', function (ev) { if (ev.target === mask) close(); });
      document.body.appendChild(mask);
      sheet = mask;
    }
    function selectOf(ev) {
      var p = ev.target;
      while (p && p.nodeType === 1) {
        if (p.tagName === 'SELECT') return p;
        p = p.parentNode;
      }
      return null;
    }
    document.addEventListener('mousedown', function (ev) {
      var sel = selectOf(ev);
      if (!sel) return;
      ev.preventDefault();
      ev.stopPropagation();
      open(sel);
    }, true);
    /* 有的 WebView 对 select 只发 click（合成事件）—— 同样拦掉，避免原生弹出的空列表 */
    document.addEventListener('click', function (ev) {
      var sel = selectOf(ev);
      if (!sel) return;
      ev.preventDefault();
      ev.stopPropagation();
      if (!sheet) open(sel);
    }, true);
    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape' || ev.keyCode === 27) close();
    }, true);
  })();

  /* ---------------- 选初始 / 剧情选择框：点任意位置立刻继续 ----------------
     那屏先播一段约 4 秒的“光束投放”动画才把三只放出来（测试：不点也会自动出），
     用户在电脑版点了半天以为卡死。屏幕右下角其实有个「跳过」(.fx-skip)，点了立刻放出。
     这里把 overlay 上任意 pointerdown 转给 .fx-skip；槽位 / 确认键 / 跳过按钮本身保持原样。 */
  (function () {
    function up(el, sel) {
      while (el && el.nodeType === 1) {
        if (el.matches && el.matches(sel)) return el;
        el = el.parentNode;
      }
      return null;
    }
    document.addEventListener('pointerdown', function (ev) {
      if (ev && ev.__pcLkTap) return;
      var t = ev.target;
      if (!t || t.nodeType !== 1) return;
      var lk = up(t, '.lk-choice');
      if (!lk) return;
      if (up(t, '.lk-slot, .lk-go, .fx-skip, button, input, select, textarea, a')) return;
      var skip = lk.querySelector('.fx-skip');
      if (!skip) return;
      ev.preventDefault();
      ev.stopPropagation();
      try {
        ev.__pcLkTap = 1;
        skip.click();          /* 跳过入场动画 = 立刻把宝可梦放出来（不代替玩家做选择） */
      } catch (e) { }
    }, true);
  })();
  try {
    if (typeof G.globalThis === 'undefined') G.globalThis = G;
  } catch (e) { }

  function def(obj, name, fn) {
    try {
      if (!obj || obj[name]) return;
      Object.defineProperty(obj, name, { value: fn, writable: true, configurable: true, enumerable: false });
    } catch (e) {
      try { obj[name] = fn; } catch (e2) { }
    }
  }

  var AP = Array.prototype, SP = String.prototype;

  /* Array.prototype.at（Chrome 92） */
  def(AP, 'at', function (i) {
    var n = this.length;
    i = Math.trunc(i) || 0;
    if (i < 0) i += n;
    return i >= 0 && i < n ? this[i] : undefined;
  });

  /* findLast / findLastIndex（Chrome 97）—— 0.5.x 里用到了 findLast */
  def(AP, 'findLast', function (fn, thisArg) {
    for (var i = this.length - 1; i >= 0; i--) if (fn.call(thisArg, this[i], i, this)) return this[i];
    return undefined;
  });
  def(AP, 'findLastIndex', function (fn, thisArg) {
    for (var i = this.length - 1; i >= 0; i--) if (fn.call(thisArg, this[i], i, this)) return i;
    return -1;
  });

  /* flat / flatMap（Chrome 69） */
  def(AP, 'flat', function (depth) {
    var d = depth === undefined ? 1 : Math.trunc(depth);
    var out = [];
    (function walk(arr, lv) {
      for (var i = 0; i < arr.length; i++) {
        var v = arr[i];
        if (lv > 0 && Array.isArray(v)) walk(v, lv - 1);
        else out.push(v);
      }
    })(this, d);
    return out;
  });
  def(AP, 'flatMap', function (fn, thisArg) {
    return AP.flat.call(AP.map.call(this, fn, thisArg), 1);
  });

  /* Object.hasOwn（Chrome 93）/ fromEntries（Chrome 73） */
  def(Object, 'hasOwn', function (o, k) { return Object.prototype.hasOwnProperty.call(o, k); });
  def(Object, 'fromEntries', function (it) {
    var o = {};
    if (!it) return o;
    for (var i = 0; i < it.length; i++) {
      var kv = it[i];
      if (kv) o[kv[0]] = kv[1];
    }
    return o;
  });

  /* String.replaceAll（Chrome 85）/ padStart / padEnd */
  def(SP, 'replaceAll', function (find, rep) {
    if (find instanceof RegExp) return this.replace(find, rep);
    return this.split(String(find)).join(String(rep));
  });
  def(SP, 'padStart', function (len, ch) {
    var s = String(this), pad = ch === undefined ? ' ' : String(ch);
    if (s.length >= len || !pad) return s;
    var need = len - s.length, fill = '';
    while (fill.length < need) fill += pad;
    return fill.slice(0, need) + s;
  });
  def(SP, 'padEnd', function (len, ch) {
    var s = String(this), pad = ch === undefined ? ' ' : String(ch);
    if (s.length >= len || !pad) return s;
    var need = len - s.length, fill = '';
    while (fill.length < need) fill += pad;
    return s + fill.slice(0, need);
  });

  /* Promise.allSettled（Chrome 76） */
  try {
    if (typeof Promise !== 'undefined' && !Promise.allSettled) {
      Promise.allSettled = function (list) {
        return Promise.all(Array.prototype.map.call(list || [], function (p) {
          return Promise.resolve(p).then(
            function (v) { return { status: 'fulfilled', value: v }; },
            function (e) { return { status: 'rejected', reason: e }; }
          );
        }));
      };
    }
  } catch (e) { }

  /* queueMicrotask（Chrome 71）—— 用 Promise.then 兜底 */
  try {
    if (!G.queueMicrotask && typeof Promise !== 'undefined') {
      G.queueMicrotask = function (fn) {
        Promise.resolve().then(fn)['catch'](function (err) { setTimeout(function () { throw err; }, 0); });
      };
    }
  } catch (e) { }

  /* requestIdleCallback（Chrome 47）—— pc-idle 的分片器优先用它 */
  try {
    if (!G.requestIdleCallback) {
      G.requestIdleCallback = function (fn) {
        var start = Date.now();
        return setTimeout(function () {
          fn({
            didTimeout: false,
            timeRemaining: function () { return Math.max(0, 50 - (Date.now() - start)); }
          });
        }, 1);
      };
      G.cancelIdleCallback = function (id) { clearTimeout(id); };
    }
  } catch (e) { }

  /* structuredClone（Chrome 98）—— 用 JSON 往返兜底（游戏存档都是纯数据） */
  try {
    if (!G.structuredClone) {
      G.structuredClone = function (v) { return v === undefined ? v : JSON.parse(JSON.stringify(v)); };
    }
  } catch (e) { }

  /* AbortController（Chrome 66）—— 官方 UI.modal 会 new AbortController() */
  try {
    if (!G.AbortController) {
      G.AbortController = function () {
        var self = this;
        this.signal = { aborted: false, addEventListener: function () { }, removeEventListener: function () { } };
        this.abort = function () { self.signal.aborted = true; };
      };
    }
  } catch (e) { }

  /* Element.closest / matches（Chrome 41） */
  try {
    var EP = Element.prototype;
    if (!EP.matches) {
      EP.matches = EP.msMatchesSelector || EP.webkitMatchesSelector || function (sel) {
        var m = (this.document || this.ownerDocument).querySelectorAll(sel), i = m.length;
        while (i-- > 0) if (m[i] === this) return true;
        return false;
      };
    }
    if (!EP.closest) {
      EP.closest = function (sel) {
        var el = this;
        while (el && el.nodeType === 1) {
          if (el.matches(sel)) return el;
          el = el.parentElement || el.parentNode;
        }
        return null;
      };
    }
  } catch (e) { }

  /* Number.isInteger / isFinite / isNaN（Chrome 34，老 WebView 有个别缺失） */
  def(Number, 'isInteger', function (v) { return typeof v === 'number' && isFinite(v) && Math.floor(v) === v; });
  def(Number, 'isFinite', function (v) { return typeof v === 'number' && isFinite(v); });
  def(Number, 'isNaN', function (v) { return typeof v === 'number' && isNaN(v); });

  /* 静态资源兜底：旧 WebView 对 <link rel=preconnect> 支持不全，无害 */
  try {
    document.documentElement.className += ' pc-compat';
  } catch (e) { }
})();