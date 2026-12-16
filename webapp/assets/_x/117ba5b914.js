/*
 * pc-ui.js —— 公共层：toast / 浮动按钮宿主 / 面板样式 / 外部链接
 *
 * 样式全部用 #pc-hud 前缀（提高特异性，压过游戏 light/dark 主题对 button/color 的影响），
 * 并且所有颜色都显式写死，保证**浅色模式下也一样清楚**。
 * 面板布局用 grid-auto-rows:min-content + align-content:start，避免按钮被拉高出现“空行”。
 */
(function () {
  if (window.__pcUI) return;

  var CSS = [
    '#pc-hud{position:fixed;inset:0;pointer-events:none;z-index:2147483000;font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color-scheme:dark}',
    '#pc-hud *{box-sizing:border-box}',

    /* ---- 悬浮球：精灵球图标（内联 SVG，46px，不依赖游戏贴图） ---- */
    '#pc-hud .pc-fab{position:fixed;z-index:2147483003;width:52px;height:52px;border-radius:50%;pointer-events:auto;',
    'background:transparent;border:0;box-shadow:0 4px 12px rgba(0,0,0,.55);',
    'touch-action:none;user-select:none;-webkit-user-select:none;cursor:pointer;',
    'transition:transform .12s,box-shadow .12s}',
    '#pc-hud .pc-fab svg{display:block;width:100%;height:100%;pointer-events:none}',
    '#pc-hud .pc-fab:active{transform:scale(.92)}',
    '#pc-hud .pc-fab.pc-hide{display:none}',

    /* ---- 面板（PACKAGING-RULES §3.5.1③：工具面板视觉规范，纯色 / 描边 / 单一强调色） ---- */
    '#pc-hud .pc-panel,#pc-hud .pcx-imp{--c-bg:#FFFFFF;--c-bg-header:#FAFAF9;--c-surface:#F4F4F2;--c-surface-hi:#ECECEA;--c-input:#FFFFFF;--c-line:#E2E2DF;--c-line-strong:#CFCFCB;--c-text:#1C1D1F;--c-text-dim:#62666B;--c-text-faint:#93979C;--c-accent:#4A6E9E;--c-danger:#B0574C;--c-accent-soft:rgba(74,110,158,.15)}',
    '#pc-hud .pc-panel{',
    'position:fixed;pointer-events:auto;width:min(300px,calc(100vw - 24px));height:min(72vh,560px);display:none;flex-direction:column;',
    'background:var(--c-bg);color:var(--c-text);border:1px solid var(--c-line-strong);border-radius:14px;',
    'box-shadow:0 10px 28px rgba(0,0,0,.45);overflow:hidden;color-scheme:dark;font:500 13px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}',
    '#pc-hud .pc-panel[data-pc-theme="dark"],#pc-hud .pcx-imp[data-pc-theme="dark"]{--c-bg:#141517;--c-bg-header:#1A1C1F;--c-surface:#202226;--c-surface-hi:#26292E;--c-input:#191B1E;--c-line:#2E3136;--c-line-strong:#3A3E44;--c-text:#E8E9EB;--c-text-dim:#9BA1A8;--c-text-faint:#6B7178;--c-accent:#8CA9CF;--c-danger:#C4756B;--c-accent-soft:rgba(140,169,207,.15);color-scheme:dark}',
    '#pc-hud .pc-panel.pc-on{display:flex;animation:pcIn .22s cubic-bezier(.22,.61,.36,1)}@keyframes pcIn{from{opacity:0;transform:scale(.92);transform-origin:100% 80%}to{opacity:1;transform:scale(1)}}@media (prefers-reduced-motion:reduce){#pc-hud .pc-panel.pc-on{animation:none}}',
    '#pc-hud .pcx-head{display:flex;align-items:center;gap:10px;padding:10px 12px;background:var(--c-bg-header);',
    'border-bottom:1px solid var(--c-line);cursor:move;touch-action:none;flex:0 0 auto}',
    '#pc-hud .pc-brand{width:32px;height:32px;border-radius:8px;background:var(--c-accent);color:#fff;',
    'font:600 12px/32px system-ui,sans-serif;text-align:center;flex:0 0 auto;letter-spacing:.5px}',
    '#pc-hud .pc-titles{flex:1 1 auto;min-width:0}',
    '#pc-hud .pc-title{font:600 14px/1.35 system-ui,sans-serif;color:var(--c-text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '#pc-hud .pc-sub{font:400 11.5px/1.45 system-ui,sans-serif;color:var(--c-text-dim);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '#pc-hud .pc-ico{width:28px;height:28px;flex:0 0 auto;border:1px solid var(--c-line);border-radius:8px;background:transparent;',
    'color:var(--c-text-dim);font:500 13px/1 system-ui,sans-serif;cursor:pointer;padding:0}',
    '#pc-hud .pc-ico:hover{background:var(--c-surface-hi);color:var(--c-text)}',
    '#pc-hud .pc-tabs{display:flex;flex:0 0 auto;border-bottom:1px solid var(--c-line);background:var(--c-bg-header)}',
    '#pc-hud .pc-tab{flex:1 1 0;min-width:0;height:38px;border:0;background:transparent;color:var(--c-text-dim);',
    'font:600 12px/1 system-ui,sans-serif;cursor:pointer;position:relative;padding:0 2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '#pc-hud .pc-tab.pc-on{color:var(--c-text);font-weight:700}',
    '#pc-hud .pc-tab.pc-on::after{content:"";position:absolute;left:12%;right:12%;bottom:-1px;height:2px;background:var(--c-accent);border-radius:2px}',
    '#pc-hud .pc-content{flex:1 1 auto;min-height:0;display:flex;flex-direction:column}',
    '#pc-hud .pc-tabpane{display:none;flex:1 1 auto;min-height:0;overflow-y:auto;overflow-x:hidden;padding:10px;',
    'gap:6px;flex-direction:column;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;touch-action:pan-y}',
    '#pc-hud .pc-tabpane.pc-on{display:flex}',
    '#pc-hud .pc-body{padding:0;margin:0}',
    '#pc-hud .pc-sec{margin:0 0 10px}',
    '#pc-hud .pc-sec:last-child{margin-bottom:0}',
    '#pc-hud .pc-sec>h4{margin:0 0 6px;font:600 10.5px/1.35 system-ui,sans-serif;letter-spacing:.06em;color:var(--c-text-faint)}',
    '#pc-hud .pcx-rows{display:block;min-height:0;height:auto;padding:0;margin:0}',
    '#pc-hud .pc-row{display:flex;gap:6px;margin:0 0 6px}',
    '#pc-hud .pc-row:last-child{margin-bottom:0}',
    '#pc-hud .pc-btn{appearance:none;-webkit-appearance:none;display:flex;align-items:center;justify-content:center;',
    'flex:1 1 0;min-width:0;height:34px;padding:0 6px;margin:0;border:1px solid var(--c-line);border-radius:8px;',
    'background:var(--c-surface);color:var(--c-text);font:500 12.5px/1.2 system-ui,sans-serif;cursor:pointer;text-align:center;',
    'white-space:nowrap;overflow:hidden;text-overflow:ellipsis;transition:background .16s,border-color .16s}',
    '#pc-hud .pc-btn:hover{background:var(--c-surface-hi)}',
    '#pc-hud .pc-btn:active{background:var(--c-surface-hi);border-color:var(--c-line-strong)}',
    '#pc-hud .pc-btn.pc-on{background:var(--c-accent);border-color:var(--c-accent);color:#fff;font-weight:600}',
    '#pc-hud .pcx-imp{position:fixed;top:0;right:0;bottom:0;left:0;z-index:2147483004;pointer-events:auto;background:rgba(0,0,0,.72);padding:16px;display:flex;align-items:center;justify-content:center;color-scheme:light}',
    '#pc-hud .pcx-imp[data-pc-theme="dark"]{color-scheme:dark}',
    '#pc-hud .pcx-imp-box{width:100%;max-width:480px;max-height:100%;overflow:auto;display:flex;flex-direction:column;gap:10px;padding:16px;border:1px solid var(--c-line-strong);border-radius:14px;',
    'background:var(--c-bg);color:var(--c-text);box-shadow:0 12px 40px rgba(0,0,0,.45);font:500 14px/1.45 system-ui,sans-serif}',
    '#pc-hud #pcx-imp-title{font-weight:700}',
    '#pc-hud .pcx-imp-hint{margin:0;color:var(--c-text-dim);font-size:12px;overflow-wrap:anywhere}#pc-hud .pcx-imp-error{color:var(--c-danger)}',
    '#pc-hud .pcx-imp-row{display:flex;flex-shrink:0;gap:8px}#pc-hud .pcx-imp [hidden]{display:none!important}',
    '#pc-hud .pcx-imp textarea{width:100%;min-height:72px;height:clamp(72px,29vh,220px);padding:8px;resize:vertical;user-select:text;-webkit-user-select:text;color:var(--c-text);background:var(--c-input);border:1px solid var(--c-line-strong);border-radius:8px;font:14px/1.45 monospace}',
    '#pc-hud .pcx-imp textarea::placeholder{color:var(--c-text-dim);opacity:1}',
    '#pc-hud .pcx-imp[data-pc-theme="dark"] .pc-btn.pc-on{color:#141517}#pc-hud .pcx-imp .pc-btn:disabled{opacity:.55;cursor:default}',
    '#pc-hud .pc-gap{flex:1 1 0;min-width:0}',
    '#pc-hud .pc-foot{flex:0 0 auto;font:400 10.5px/1.4 system-ui,sans-serif;color:var(--c-text-faint);',
    'padding:6px 12px 8px;border-top:1px solid var(--c-line);background:var(--c-bg-header);display:flex;gap:8px;align-items:center;justify-content:space-between}',
    '#pc-hud .pc-foot .pc-ver{font-variant-numeric:tabular-nums;flex:0 0 auto}',
    /* 日志页（§3.5.1④） */
    '#pc-hud .pc-logbar{display:flex;gap:6px;padding:0 0 8px;flex:0 0 auto}',
    '#pc-hud .pc-logbar .pc-btn{flex:0 0 auto;height:30px;padding:0 10px;font-size:12px}',
    '#pc-hud .pc-loglist{flex:1 1 auto;min-height:0;overflow-y:auto;border:1px dashed var(--c-line);border-radius:10px;',
    'padding:6px;display:flex;flex-direction:column;gap:4px;overscroll-behavior:contain}',
    '#pc-hud .pc-logrow{display:grid;grid-template-columns:58px 38px minmax(0,1fr);gap:6px;',
    'font:400 11px/1.4 ui-monospace,Menlo,Consolas,monospace;color:var(--c-text-dim);word-break:break-word;user-select:text;-webkit-user-select:text}',
    '#pc-hud .pc-logrow .t{font-variant-numeric:tabular-nums;color:var(--c-text-faint)}',
    '#pc-hud .pc-logrow .lv{font-weight:600}',
    '#pc-hud .pc-logrow[data-lv="修改"] .lv{color:var(--c-accent)}',
    '#pc-hud .pc-logrow[data-lv="信息"] .lv{color:var(--c-text-dim)}',
    '#pc-hud .pc-logrow[data-lv="警告"] .lv{color:#C9A227}',
    '#pc-hud .pc-logrow[data-lv="错误"] .lv{color:var(--c-danger)}',
    '#pc-hud .pc-logrow .m{color:var(--c-text);white-space:pre-wrap}',
    '#pc-hud .pc-empty{padding:18px 8px;text-align:center;color:var(--c-text-faint);font-size:12px}',
    /* 移动端：屏幕小，面板不能太大（用户明确要求：宽度留 24px，高≤68vh/520px） */
    '@media (max-width:480px){#pc-hud .pc-panel{width:min(260px,calc(100vw - 32px));height:min(64vh,480px);border-radius:12px}',
    '#pc-hud .pc-btn{height:36px;font-size:12px}#pc-hud .pc-tab{font-size:11.5px}#pc-hud .pc-tabpane{padding:8px}}',
    /* ---- 自绘 toast（游戏 UI 不可用时兜底）---- */
    /* 抬到菜单栏上方：底栏在任何机型上都不该被我们的浮层压到（pointer-events:none 已保证不吞点击，
       这里再避免视觉遮挡 —— WebView 104 上曾出现「底栏点不动」的反馈）。 */
    '#pc-hud .pc-toast{position:fixed;left:50%;transform:translateX(-50%);bottom:calc(96px + env(safe-area-inset-bottom));',
    'pointer-events:none;background:#0b0e14;color:#fff;font:600 12px/1.4 system-ui,sans-serif;padding:8px 12px;',
    'border-radius:9px;border:1px solid rgba(255,255,255,.2);max-width:86vw;text-align:center;',
    'box-shadow:0 8px 22px rgba(0,0,0,.55);opacity:0;transition:opacity .18s}',
    '#pc-hud .pc-toast.pc-show{opacity:1}',

    /* ---- 启动横幅 ---- */
    '#pc-hud .pc-banner{position:fixed;left:50%;transform:translateX(-50%);top:calc(10px + env(safe-area-inset-top));',
    'pointer-events:none;width:min(420px,92vw);background:#151a26;color:#f2f5fb;border:1px solid rgba(255,203,5,.6);',
    'border-radius:12px;padding:11px 13px;box-shadow:0 14px 34px rgba(0,0,0,.6);font:600 13px/1.45 system-ui,sans-serif;',
    'opacity:0;transition:opacity .25s;z-index:2147483001}',
    '#pc-hud .pc-banner.pc-show{opacity:1}',
    '#pc-hud .pc-banner button{pointer-events:auto}',
    '#pc-hud .pc-banner .pc-b-t{font-size:13px;font-weight:800;margin-bottom:3px;color:#ffcb05}',
    '#pc-hud .pc-banner .pc-b-s{font-size:12px;color:#c8d2e2;font-weight:500}',
    '#pc-hud .pc-banner .pc-b-row{display:flex;gap:7px;margin-top:9px}',
    '#pc-hud .pc-banner button{flex:1;appearance:none;border:0;border-radius:8px;padding:8px 9px;font:700 12px system-ui,sans-serif;cursor:pointer}',
    '#pc-hud .pc-banner .pc-go{background:linear-gradient(90deg,#ffcb05,#f0a022);color:#1b1608}',
    '#pc-hud .pc-modal{position:fixed;inset:0;z-index:2147485000;display:flex;align-items:center;justify-content:center;',
    'background:rgba(6,9,15,.72);pointer-events:auto;padding:18px}',
    '#pc-hud .pc-modal-card{width:min(380px,92vw);background:#151a26;color:#f2f5fb;border:1px solid rgba(255,203,5,.55);',
    'border-radius:13px;padding:15px 15px 12px;box-shadow:0 18px 44px rgba(0,0,0,.66);font:600 13px/1.55 system-ui,sans-serif}',
    '#pc-hud .pc-modal-body{font-weight:600}',
    '#pc-hud .pc-modal-row{display:flex;gap:8px;margin-top:13px}',
    '#pc-hud .pc-modal-btn{flex:1;appearance:none;border:0;border-radius:9px;padding:10px 9px;',
    'font:700 13px system-ui,sans-serif;cursor:pointer;background:rgba(255,255,255,.14);color:#e6ecf6}',
    '#pc-hud .pc-modal-btn.gold{background:linear-gradient(90deg,#ffcb05,#f0a022);color:#1b1608}',
    '#pc-hud .pc-modal-btn.ghost{background:rgba(255,255,255,.1);color:#c8d2e2}',
    '#pc-hud .pc-banner .pc-no{background:rgba(255,255,255,.14);color:#e6ecf6}',
    /* ---- WebView <=104 布局兜底 ----
       上游 0.5.141 的 CSS 用了 55 处 :has()（Chrome 105+ 才有）。WebView 104 会把整条规则丢掉，
       于是 #app>main{padding-top:0} / .side{padding-block:0} 之类不再生效：
       冒险页内容被挤走、底部菜单栏所在层叠错乱 —— 表现正是「界面能看见但底栏怎么点都没反应」。
       下面只在「不支持 :has()」时补回关键布局，新机型完全不受影响。 */
    '@supports not selector(:has(*)){',
    'html,body{overscroll-behavior:none}',
    '#app>.topbar{margin-bottom:0!important}',
    '#app>.side{padding-block:0!important}',
    '#app>main{padding-top:0!important;min-height:0!important}',
    '#screen-adventure{min-height:0!important}',
    '#screen-adventure>.adv-side{display:flex!important}',
    '#tabs{position:relative;z-index:60!important;pointer-events:auto!important}',
    '#tabs>*{pointer-events:auto!important}',
    '}',


    /* ---- 隐藏后左上角热区 ---- */
    '#pc-hud .pc-hit{position:fixed;left:0;top:0;width:72px;height:72px;pointer-events:auto;z-index:2147482999;background:transparent}'
  ].join('');

  var styleEl = document.createElement('style');
  styleEl.id = 'pc-style';
  styleEl.textContent = CSS;
  (document.head || document.documentElement).appendChild(styleEl);

  var hud = document.createElement('div');
  hud.id = 'pc-hud';
  (document.body || document.documentElement).appendChild(hud);

  var toastEl = document.createElement('div');
  toastEl.className = 'pc-toast';
  hud.appendChild(toastEl);
  var toastTimer = null;

  function gameToast(text) {
    try {
      var T = window.__pcT;
      if (T && T.UI && typeof T.UI.toast === 'function') { T.UI.toast(String(text)); return true; }
    } catch (e) { }
    return false;
  }

  function toast(text, ms) {
    if (gameToast(text)) return;
    toastEl.textContent = String(text);
    toastEl.classList.add('pc-show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove('pc-show'); }, ms || 2400);
  }

  function el(tag, cls, html) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (html != null) n.innerHTML = html;
    return n;
  }

  function openUrl(url) {
    try {
      if (window.PcAndroid && window.PcAndroid.openUrl) { window.PcAndroid.openUrl(url); return; }
    } catch (e) { }
    try { window.open(url, '_blank'); } catch (e) { }
  }

  /* 游戏就绪：__pcT 是 patch-shim 挂出来的内部命名空间代理 */
  function whenReady(fn, timeoutMs) {
    var started = Date.now();
    (function poll() {
      var T = window.__pcT;
      if (T && T.Game && T.Game.S && T.UI && T.CONFIG) {
        try { console.log('[pc] game ready'); } catch (e) { }
        try { fn(T); } catch (e) { console.warn('[pc] ready callback failed', e); }
        return;
      }
      if (Date.now() - started > (timeoutMs || 90000)) return;
      setTimeout(poll, 150);
    })();
  }

  function banner(opts) {
    var b = el('div', 'pc-banner');
    b.innerHTML = '<div class="pc-b-t"></div><div class="pc-b-s"></div><div class="pc-b-row"></div>';
    b.querySelector('.pc-b-t').textContent = opts.title || '';
    b.querySelector('.pc-b-s').textContent = opts.text || '';
    var row = b.querySelector('.pc-b-row');
    (opts.buttons || []).forEach(function (btn) {
      var t = el('button', btn.primary ? 'pc-go' : 'pc-no');
      t.textContent = btn.label;
      t.onclick = function () {
        hide();
        try { btn.onClick && btn.onClick(); } catch (e) { }
      };
      row.appendChild(t);
    });
    hud.appendChild(b);
    requestAnimationFrame(function () { b.classList.add('pc-show'); });
    var timer = opts.ms ? setTimeout(hide, opts.ms) : null;
    function hide() {
      if (timer) clearTimeout(timer);
      b.classList.remove('pc-show');
      setTimeout(function () { b.remove(); }, 280);
    }
    return { hide: hide };
  }
  /* ---- 存档键发现（上游可能改键名，任何脚本都不得硬编码字符串） ---- */
  var SAVE_CACHE = null;
  function looksLikeSave(o) {
    if (!o || typeof o !== 'object' || Array.isArray(o)) return false;
    return ('lastTick' in o) || ('mons' in o) || ('dex' in o) || ('money' in o);
  }
  function saveKey() {
    if (SAVE_CACHE) return SAVE_CACHE;
    var keys = [], i, k;
    try { for (i = 0; i < localStorage.length; i++) { k = localStorage.key(i); if (k) keys.push(k); } } catch (e) { return null; }
    /* 名字像存档的排前面，避免误判其它 JSON 缓存 */
    keys.sort(function (a, b) {
      var ra = /save|pokecatch|^pc[.\-]/i.test(a) ? 0 : 1;
      var rb = /save|pokecatch|^pc[.\-]/i.test(b) ? 0 : 1;
      return ra - rb;
    });
    for (i = 0; i < keys.length; i++) {
      try {
        var raw = localStorage.getItem(keys[i]);
        if (!raw || raw.charAt(0) !== '{') continue;
        if (looksLikeSave(JSON.parse(raw))) { SAVE_CACHE = keys[i]; return SAVE_CACHE; }
      } catch (e) { }
    }
    return null;
  }
  function rawSave() {
    var k = saveKey();
    if (!k) return null;
    try {
      var o = JSON.parse(localStorage.getItem(k));
      return looksLikeSave(o) ? o : null;
    } catch (e) { return null; }
  }
  function putSave(o) {
    var k = saveKey();
    if (!k) return false;
    try { localStorage.setItem(k, JSON.stringify(o)); return true; } catch (e) { return false; }
  }

  /* 悬浮球图标：内联 SVG 精灵球（上半 #e3350d / 下半 #f7f7f7 / 中间黑带 / 中心白圈黑描边）。
     不用游戏贴图，避免换版本时该贴图改名/缺失导致悬浮球变空白。 */
  function ballIcon() {
    return '<svg viewBox="0 0 100 100" aria-hidden="true" focusable="false">'
      + '<clipPath id="pcBallClip"><circle cx="50" cy="50" r="46"/></clipPath>'
      + '<circle cx="50" cy="50" r="46" fill="#f7f7f7"/>'
      + '<g clip-path="url(#pcBallClip)">'
      + '<rect x="0" y="0" width="100" height="47" fill="#e3350d"/>'
      + '<rect x="0" y="43" width="100" height="14" fill="#1a1a1a"/>'
      + '<rect x="0" y="53" width="100" height="47" fill="#f7f7f7"/>'
      + '</g>'
      + '<circle cx="50" cy="50" r="46" fill="none" stroke="#1a1a1a" stroke-width="4"/>'
      + '<circle cx="50" cy="50" r="13" fill="#f7f7f7" stroke="#1a1a1a" stroke-width="5"/>'
      + '</svg>';
  }

  /* 统一弹窗：优先委托游戏原生 __pcT.UI.modal（样式与游戏一致），
     不可用时用自带遮罩兜底。返回 Promise，resolve 为被点按钮的 value。 */
  function modal(opt) {
    opt = opt || {};
    /* 始终用自带弹窗：游戏 modal 的返回值不保证是 Promise，
       「图鉴全开」这类需要读取用户选择的流程会拿不到结果。 */
    return new Promise(function (resolve) {
      var wrap = document.createElement('div');
      wrap.className = 'pc-modal';
      var card = document.createElement('div');
      card.className = 'pc-modal-card';
      card.innerHTML = '<div class="pc-modal-body">' + (opt.body || '') + '</div>';
      var row = document.createElement('div');
      row.className = 'pc-modal-row';
      var done = false;
      function close(v) { if (done) return; done = true; try { wrap.remove(); } catch (e) { } resolve(v); }
      var acts = opt.actions || [{ label: '\u597d', cls: 'gold', value: 1 }];
      acts.forEach(function (a) {
        var b = document.createElement('button');
        b.className = 'pc-modal-btn ' + (a.cls || '');
        b.textContent = a.label || '\u597d';
        b.onclick = function () { close(a.value == null ? 1 : a.value); };
        row.appendChild(b);
      });
      card.appendChild(row);
      wrap.appendChild(card);
      wrap.addEventListener('click', function (e) {
        if (e.target === wrap && opt.dismissable !== false) close(0);
      });
      (hud || document.body || document.documentElement).appendChild(wrap);
      var inp = card.querySelector('input');
      if (inp) setTimeout(function () { try { inp.focus(); } catch (e) { } }, 60);
    });
  }

  /* ---------------- 更新日志汉化 ----------------
     官方 a.CHANGELOG 每条只有 fr（date/title/md 本体）+ en + es，中文玩家走
     He(entry) = entry[lang] || entry.en → 看到的是英文。
     这里给最近两版补 zh-Hans {title, md}；渲染函数只认 `## `/`• `/段落三种行，
     所以译文必须保持同样格式。 */
  var CL_ZH = [

    {
      key: "🐛 v0.6.251 ·",
      title: "🐛 v0.6.251 · 问题修复",
      md: `
本次更新让推币机更慷慨、敌方组织手下使用自己的宝可梦，并修复若干问题。

## ⚖️ 平衡
• 推币机：物品从橱窗掉落的频率大幅提高。
• 推币机：两个绿色格子（返还硬币和奖品的格子）变得更宽。

## 🗺️ 冒险
• 敌方组织（火箭队、||水舰队、火岩队、银河队、等离子队和闪焰队||）的手下以及 ||卡洛斯的不良少年|| 现在使用各自游戏中的宝可梦，不再使用当地宝可梦。他们的等级和野生宝可梦不变。
• 对战塔和糖果工厂：训练家的外观现在与队伍一致。钓鱼者不再带火属性队伍。
• ||卡洛斯||的训练家会出现在对战塔和糖果工厂，||合众||训练家也会出现在糖果工厂。
• 圣诞礼物：||卡洛斯||连接后，冬季蛋可以开出 ||冰雪龙和冰宝家族||。

## 🐛 问题修复
• 活动页：在巴黎时间午夜后的几分钟内打开标签页会让游戏卡死。现在不会了。
• 离线时间：当手机让页面停在屏幕上，或更新在游戏刚打开后重载游戏时，你的离线时间可能丢失。现在会计算。
• 图鉴：||未知图腾||的任何字母都计入该物种。之前只有字母 A 才计入 ||城都|| 图鉴完成度。
• 交换：菜单可能显示有报价，打开后却是空列表。旧报价不再计入，界面会打开有新报价的标签页。
• 交换：界面计算量大幅减少，尤其是在 PC 很大时。
• 边框：页面会立刻打开，不再卡住几秒。
• 超级石：「异色」视图会显示异色传说超级进化的颜色和你的捕获情况。
• 精英区域和超级团体战：地图显示真正出战的队伍，只带一只传说宝可梦。之前可能显示两只，第二只并不参战。
• 推币机帮助说的是中间格子，实际是两个绿色格子才给奖励。
`
    },

    {
      key: "🐛 v0.6.25 ·",
      title: "🐛 v0.6.25 · 问题修复",
      md: `
本次修复线上存档的问题。

## 🐛 问题修复
• 0.6.249 之后，「发现两个存档」窗口在单台设备上仍会打开：原因已修复。只有两台设备确实各有一个不同存档时才会打开。
`
    },

    {
      key: "🐛 v0.6.249 ·",
      title: "🐛 v0.6.249 · 问题修复",
      md: `
本次修复线上存档的问题。

## 🐛 问题修复
• 单台设备上，「发现两个存档」窗口可能会打开，让你在自己的存档和它本身之间选择，例如手机在后台关闭标签页或网络中断时。现在这种情况不会再打开；只有两台设备确实各有一个不同存档时才会打开。
`
    },

    {
      key: "⚖️ v0.6.248 ·",
      title: "⚖️ v0.6.248 · 平衡调整",
      md: `
本次调整交换与超级石，并修复若干问题。

## ⚖️ 平衡
• 与世界训练家的交换：你能接受的异色报价现在跟随你的异色图鉴。图鉴越完整，遇到的报价越多。
• 章节超级团体战：连续 30 次胜利没有超级石后，每场胜利使概率提升 0.5 点，与金色节点一致。

## 🐛 问题修复
• 「正在游戏」的训练家计数显示了比实际更多的玩家：现在显示正确数量。
• 当你向世界训练家指定 ||彩粉蝶|| 花纹时，现在会收到该花纹。
• 「好友」筛选在世界训练家交换后一直为空，已从他们的面板移除。
`
    },

    {
      key: "🐛 v0.6.247 ·",
      title: "🐛 v0.6.247 · 问题修复",
      md: `
本次修复超级传说团体战与交换的问题。

## 🐛 问题修复
• 超级传说团体战：刷新页面后（更新、手机在后台关闭标签页），它的捕捉会把你送回章节，常常就在扔出精灵球之后——无论是画面上还是离线期间。现在捕捉会持续到团体战结束。
• 与世界训练家的交换：你在线发布的异色报价，现在从发布那一刻起就计入当天的异色交换次数。修复前多发布的一条报价会退还给你，而不是被换走。
`
    },

    {
      key: "🐛 v0.6.246 ·",
      title: "🐛 v0.6.246 · 问题修复",
      md: `
本次修复心愿、超级传说团体战与培育屋的问题。

## 🐛 问题修复
• 心愿：普通 5 种、异色 5 种，分开计算。12 月 14 日之前钉住的 ||彩粉蝶|| 花纹心愿会重新显示在「我的心愿」里，可以移除。
• 12 月 12 日重新配色的异色（||霸道熊猫、独剑鞘、好啦鱿、乌贼王、飘浮泡泡及其天气形态、南瓜精及其尺寸||）现在显示正确的颜色。
• 超级传说团体战：它的捕捉在你离开期间也会继续，和它的异色版本一样。
• 原始盖欧卡：返还其阶级宝石时，错误地最多返还了 15 颗水之至尊宝石。现在只返还其 I 阶的宝石，多出的部分会收回。留在培育屋的原始盖欧卡也会被收回，并返还其阶级宝石。
• 培育屋：超级进化后的宝可梦重新获得培育屋中同家族成员的 XP。
`
    },

    {
      key: "🐛 v0.6.245 ·",
      title: "🐛 v0.6.245 · 问题修复",
      md: `
本次修复超级传说团体战与每日活动的问题。

## 🐛 问题修复
• 超级传说团体战：现在以捕捉开场，每球 1%（每次胜利一球），和它的异色版本一样。捕获后开放精英 I 至 V，然后是它的异色版本捕捉。精英 I 现在会给予一颗至尊宝石。
• I 阶原本不扔球就给出原始盖欧卡：普通和异色的原始盖欧卡都会被收回，其团体战从头开始。已经获得的宝石和边框会保留。
• 刚过午夜时，团体战、超级团体战、糖果工厂、宝可方块首领和圣诞礼物会显示「今天的日程几分钟后就到」，而不是报错，并在准备好后自动加载。
• 超级传说团体战的横幅在它关闭的日子有了新的背景。
`
    },

    {
      key: "🐛 v0.6.244 ·",
      title: "🐛 v0.6.244 · 问题修复",
      md: `
三项修复。

## 🐛 问题修复
• 与世界训练家的交换：先选择你给出的异色，或请求神秘异色时，窗口会关闭。已修复。
• 章节天气：当所需天气落在章节的另一个地点时，不会再给某只宝可梦标注「现在」（例如湖泊暴雪时，217 号道路的 ||洛托姆（寒冷形态）||）。
• 手机上你的头像边框不再被屏幕顶部裁掉。
`
    },

    {
      key: "🐛 v0.6.243 ·",
      title: "🐛 v0.6.243 · 问题修复",
      md: `
本次调整交换、糖果工厂新增「优化」按钮、提高部分超级石的概率，并修复若干问题。

## ⚖️ 交换
• 心愿已根据之前的交换改动调整：你心愿中的物种会有略多报价，但不会一下子涌入大量报价。

## 🍬 糖果工厂
• 队伍选择现在有「优化」按钮：它会挑选你对付当天属性最强的宝可梦。

## 💎 超级石
• 金色节点的超级石现在也会在长时间连续没有出石头之后提高概率，和超级团体战一样。

## 🐛 问题修复
• 交换：「寻找的物种」不再提供野外找不到的 ||彩粉蝶|| 花纹。
• 宝可方块首领：当天还剩一次攻击时，不再显示「明天有新首领」。
• 游戏城：开启游戏城所需访问的地区名称会以你的语言显示。
`
    },

    {
      key: "⚖️ v0.6.242 ·",
      title: "⚖️ v0.6.242 · 平衡调整",
      md: `
本次调整糖果工厂，并修复超级石的问题。

## ⚖️ 糖果工厂
• 糖果工厂的超级糖果略有调整：30 层之前每 10 层给 5 个，之后每 20 层给 5 个（50、70、90……）。

## 🐛 问题修复
• 章节超级团体战：一个问题让连续胜利却没有超级石时，概率提升得远比预期快，尤其是异色石头。现在会按预期速度提升。
`
    },

    {
      key: "⚖️ v0.6.241 ·",
      title: "⚖️ v0.6.241 · 平衡调整",
      md: `
本次调整与世界训练家的交换，并修复手机上的菜单。

## ⚖️ 交换
• 世界训练家的报价数量已调整得更合理：每条报价在线保留的时间也更长。
• 他们的需求和神秘异色报价也按同样方向调整。
• 每日异色交换次数上限不变。

## 🐛 问题修复
• 手机：收藏和活动菜单里的标签名称重新显示。
`
    },

    {
      key: "✨ v0.6.24 ·",
      title: "✨ v0.6.24 · 新内容",
      md: `
游戏转入单机模式：交换改为与世界训练家进行。好友、团体战盟友、对战塔的好友视图和 ||阿尔宙斯|| 的护盾保留。

## 🌍 与世界训练家的交换
• 交换改为与世界训练家进行，无需联网。他们的报价会持续上架和下架，涵盖你已到达的所有地区的物种。
• 同时最多 3 条报价，普通或异色。每条都会标明需求：非常抢手、有人要、少人问津、无人问津。需求越高，越快被训练家接手。
• 新标签「我的报价」：你进行中的报价、需求、剩余时间和「撤回报价」。
• 心愿（♥）：最多 5 个物种，出现得更频繁。有心愿物种的新报价时，标签会提醒你。
• 异色报价一应俱全：指定物种、换「任意你缺少的异色」，以及神秘异色。
• 形态可以交换：||彩粉蝶|| 的 18 种花纹，以及同一物种不同形态之间互换。
• 任务宝可梦捕获后可以交换：||花岩怪、洛托姆及其形态、燃烧虫、火神蛾和牙牙家族||。此前它们的格子是锁定的，并提示先完成任务。
• 筛选：可按地区筛选，异色标签里还有「图鉴中缺少的」。
• 每日按稀有度统计的异色交换次数仍会显示。

## 🔎 便利
• 全局按家族搜索（PC、图鉴、队伍选择器、交换）：「小火龙」也能找到火恐龙和喷火龙。
• 团体战和传说区域中的「最多人选择」改为「推荐宝可梦」：从你所在地区选出 6 只克制首领的强力宝可梦，和精英模式一样。传说区域的「队伍」标签被移除。
• 动态只显示你的好友。
• 推荐的团体战盟友不再有惩罚：每人有 I 至 III 的阶级，并拥有其训练家职业对应属性的宝可梦（游泳者：水，登山男：岩石和地面……）。
• 你离开期间，团体战、传说区域、超级团体战、精英异色团体战和对战塔至少以 ×3 速度推进。
• 你的存档大约每 2 小时上传一次；离开或隐藏标签页时，以及点击「立即保存」时也会上传。

## 🧭 菜单
• 活动：培育屋、交换、游戏城、地下通道。活动和好友各有自己的标签。
• 收藏：图鉴在最前，然后是成就；||卡洛斯||之后是外观、边框、超级石和过场动画。
• 活动、收藏、活动页、超级石和交换换上了新图标。手机上底栏只显示图标。
• 超级石：菜单上显示自上次访问以来找到的宝石数量，每颗都标有「NEW」。

## 💎 超级进化
• 「取回超级石」被移除。它主要用于误操作后取回宝石，但会造成副作用，可能让你失去的比能取回的更多。放生超级进化宝可梦仍会返还其宝石。
• 章节超级团体战：连续胜利但没有出石头时，宝石概率会提升，并显示「▲ 超级石概率提升」。「这里可以找到」会显示两种宝石及其概率。
• 找到普通宝石后，超级团体战的首领必定是异色。
• 每种颜色只有一颗宝石：第二颗普通宝石会变成异色宝石（如果你还没有）。
• 超级团体战地点的雷暴和暴雪只会在团体战期间出现；其余时间只是下雨或下雪。
• 超级赫拉克罗斯在介绍和游戏中恢复正常体型，并且会呼吸。
• 超级团体战奖励：至尊宝石有了珠光反射。

## ✨ 新内容
• ||代欧奇希斯|| 各形态的异色：在其精英 V 之后，每周开放当周形态的异色团体战。
• ||盖诺赛克特|| 各卡带的异色：捕获异色 ||盖诺赛克特|| 和对应卡带形态后，开放其异色团体战。
• ||樱花儿（晴天形态）|| 在 ||神奥|| 的蜜树处、晴天时出现。
• 糖果工厂：不再限制每日超级糖果数量。
• ||卡洛斯||联盟之后：糖果工厂每天多一轮，宝可方块首领每天多一次攻击。

## 🐛 问题修复
• 「全部进化」不再在你已有两只带阶级的暴鲤龙时把鲤鱼王变成 XP：它会像同类一样保持暂停。
• 异色图鉴的加成在对战塔和糖果工厂也生效。
• 图鉴：初始礼物显示你自己的初始宝可梦。
• 对战塔：你离开期间结束的一周会在当前楼层停止该轮，并在「欢迎回来！」中说明。
• 精英：改版前已支付的档位会显示绿色 ✓。
• 训练家卡：图鉴完成度和胜率向下取整，只有全部完成时才显示 100%。
`
    },

    {
      key: "🐛 v0.6.233 ·",
      title: "🐛 v0.6.233 · 问题修复",
      md: `
本次更新修复 v0.6.232 之后反馈的问题。

## 🐛 问题修复
• ||朋友狩猎区||：当天每种属性现在都有对应的雷暴宝可梦，白天和夜晚都有。冰、火、幽灵、钢、龙、妖精、格斗、岩石这几天原本一只都没有。这些宝可梦改在**雷暴**（而不是下雨）时出现：||太阳珊瑚、拉鲁拉丝、玛沙那、豪力、呆火驼、飘飘球、金属怪、石丸子、单卵细胞球、灯火幽灵、迷你冰、冻原熊、花蓓蓓、黏黏宝、嗡蝠||。
• 章节详情：只有当天气落在该宝可梦栖息的路上时，才会标「现在」。||朋友狩猎区|| 之前会在雷暴下显示「雨 · 现在」，因为同章节某个城市在下雨。
• 地下通道：随存档一起丢失的远征（保存前刷新页面、设备还没写入存档）不再计入当天的远征次数。游戏之前可能说「今天结束了」，其实根本没有进行中的远征。
• 平板：团体战里的面板（对战塔商店、好友列表等）现在和手机一样可以滚动；iPad 上原本会卡住。
• 消耗品：帮助里的时长写对了。同一种树果重复食用最多叠加到 8 小时，而不是 4 小时。

感谢反馈！报告问题：Discord 的 #🐛-bugs 频道，或手机「选项 › 社区 › 报告问题」。
`
    },

    {
      key: "🐛 v0.6.232 ·",
      title: "🐛 v0.6.232 · 问题修复",
      md: `
本次更新更好地保护你的线上存档，并修复 v0.6.231 之后反馈的问题。

## ☁️ 线上存档
• 新设备或新浏览器：如果游戏读不到你的线上存档（服务器故障），它会一直重试直到读到。此前它可能反而把一份新存档发上去。

## 🐛 问题修复
• 团体战：修复了与「重复」有关的一个 bug。
• 属性：同一只宝可梦在详情页、PC、队伍选择和黑市里显示一致的属性，按它的等级与阶级计算。精英模式中，阶级高于当前档位时会显示被压低的属性；战斗不受影响。
• iPhone：关闭章节详情后页面可能卡住、无法滚动，直到重开游戏。现在游戏不再锁住页面。
• 安卓的游戏城：弹珠台可能丢失钉子、推币机可能变黑，直到重载。
• 手机端游戏城：西班牙语下「商店」标签会跑出屏幕，法语和德语下会被截断。
• 圣诞礼物：宝可元、代币、道具和蛋始终发到已解锁的地区，即使你正在别的地区游玩。
• 圣诞礼物：标记为已开启但从未收到的蛋，会在你打开下一个礼物时补发。
• 对战塔：异色超级进化在抽蛋时计入其家族。拥有异色超级水箭龟时，仍可能抽到异色杰尼龟，而你缺的是其它家族。
• 异色图鉴：不计数时，形态会与其物种一起变灰。||骑拉帝纳（起源形态）|| 之前会亮着，而 ||骑拉帝纳|| 是灰的。
• 指南：第一次进入某个页面时，「明白了」按钮不再挡住「查看指南」。
• 交换与好友：实时消息拥挤时，游戏大约每 2 分钟重新读取你的报价和好友申请。

感谢反馈！报告问题：Discord 的 #🐛-bugs 频道，或手机「选项 › 社区 › 报告问题」。
`
    },

    {
      key: "🐛 v0.6.231 ·",
      title: "🐛 v0.6.231 · 问题修复",
      md: `
本次更新修复 v0.6.23 之后反馈的问题。

## 🐛 问题修复
• 图鉴：只拥有同一物种另一种形态也算「已拥有」（例如别的花纹的 ||彩粉蝶||）。闪光 ×2 加成的「还差 N」、训练家卡图鉴，以及卡片概要里的传说宝可梦（||解放胡帕||）都会计入。
• 图鉴 ›「在哪里遇到」：每条道路显示自己真实的等级和实际会出现的宝可梦。||花叶蒂（黄花）|| 之前会错误地出现在 ||密阿雷市 · 4 号道路||，等级 16-21。
• 图鉴 ›「最近捕获」：最后以异色形态加入的物种会显示为异色，普通视图也一样。通过交换收到的异色 ||洛托姆|| 之前显示成普通颜色。
• ||梦妖魔、梦妖、顽皮熊猫、独剑鞘、小木灵||（各尺寸）和 ||飘浮泡泡||（各天气形态）的异色动态图，之前在团体战、图鉴和战斗里都显示成普通颜色。
• 交换 ›「神秘异色」：给的是「你还没有的家族」的异色。PC 里的异色超级进化现在计入该家族：已有异色超级大比鸟，就不会再给异色的波波／比比鸟／大比鸟。
• 传说区域：带计数器的条件（捕获、蛋、道具…）不再把别的行累加进去。||伊裴尔塔尔|| 之前显示 16 878 / 30 001，应为 16 877 / 30 000。
• 地下通道 ›「优化」：不惧某些守卫攻击的宝可梦不再因此被排到最前。面对「水没」类守卫时，||河马兽|| 和 ||坚盾剑怪|| 总排第一，而水系或草系其实更合适。
• 手机端：在队伍选择页面（团体战、传说区域、地下通道、糖果工厂）里，点一下队伍中的宝可梦就能取下，手指稍微移动也有效。

感谢反馈！报告问题：Discord 的 #🐛-bugs 频道，或手机「选项 › 社区 › 报告问题」。
`
    },

    {
      key: "🐛 v0.6.221 ·",
      title: "🐛 v0.6.221 · 问题修复",
      md: `
本次更新修复 v0.6.22 之后反馈的问题。

## 🐛 问题修复
• 手机端：团体战的各个面板（对战塔及其商店、宝可方块首领、糖果工厂）随页面一起滚动；iPhone 上它们原本会卡住、滚不动。关掉面板回到团体战首页时，会停在离开时的位置。
• 传说区域：解锁条件与「还差哪些宝可梦」清单都会把同一物种的所有形态算进去（例如 ||Hoopa|| 需要 ||坚盾剑怪|| 的盾牌形态）。
• 「最近捕获」不再出现重复条目，新物种仍会照常进入。
• ||Deoxys|| 那一行显示精英模式当周的形态。
• 当前树果的提示框留在战斗场景里，不再跑到别处。
• 异色图鉴：捕获到的异色不再顺带勾选它的前置进化（闪光皮卡丘不再点亮皮丘），已经存下的勾选保留。
• 一个道具通向两种物种时，每个按钮都显示对应的物种（伊布用觉醒之石：白天 ||太阳伊布||，夜晚 ||月亮伊布||）。

感谢反馈！报告问题：Discord 的 #🐛-bugs 频道，或手机「选项 › 社区 › 报告问题」。
`
    },

    {
      key: "v0.6.22 ·",
      title: "🐛 v0.6.22 · 问题修复",
      md: `
本次更新修复 v0.6.21 后反馈的问题，并为指南新增超级进化页。

## 🐛 问题修复
• 超级呆壳兽在各处都显示专用贴图，包括 12—13 号道路的超级团体战；此前浏览器仍会使用旧的呆壳兽贴图。
• iPhone：在对战塔商店等页面触碰宝可梦卡片后，页面不再失去滚动能力。只有手指按住时卡片才会抬起。
• 指南的地下通道页已改正每日远征次数：按购入的槽位为 8–10 次，而非 6 次。
• 没有道馆的章节会显示首领或最后一步的场景，例如密阿雷市、巴尔法姆香殿、闪焰队、卡洛斯冠军之路和城都愤怒之湖。

## 📖 指南
• 到达卡洛斯后，指南新增超级进化与超级石说明：超级石的作用、获取、普通和异色石头、怎样从石盒或盒子详情进化、怎样取回石头和为超级形态升阶。

感谢反馈！可在 Discord 的问题反馈频道，或手机「选项 › 社区 › 报告问题」提交问题。`
    },

    {
      key: "v0.6.21 ·",
      title: "🐛 v0.6.21 · 问题修复",
      md: `
本次更新修复 v0.6.2 后反馈的问题，恢复线上版的云存档按钮，让卡洛斯的初始宝可梦可在野外遇到，并调整几种稀有度。

## 💎 超级进化
• 章节里的超级团体战可以在离开时继续结算；天气结束后，剩余时间按进入前所在的章节计算。
• 开放卡洛斯后，超级形态排在所属地区的原物种之后，例如喷火龙之后的 006-MX 和 006-MY。它们与其他形态一样不计入图鉴完成数；异色超级形态的统计加成归原物种所在地区。
• 差不多娃娃与百变怪独处培育屋时恢复产蛋，只有还有另一位亲本时才照看孵化。
• 精英资料和传说超级团体战中，推荐但未持有的宝可梦会变灰，未见过的显示「???」剪影。超级石帮助补充说明进化会保留等级和阶级。

## ⛏️ 地下通道
• 柜台暂不提供至尊宝石，晶洞仍可开出。派出已升阶的超级形态远征不会重置阶级，也不会误提示返还宝石。

## ⚖️ 稀有度
• 超级进化相关物种调整为与超级形态相同的稀有度：胡地、耿鬼、暴鲤龙、电龙、大钢蛇、黑鲁加和波士可多拉为稀有；勾魂眼、大嘴娃为不常见。
• 电击兽、电击魔兽、迷唇姐和巨翅飞鱼随其幼年形态改为稀有。它们和小球飞鱼的野外遇敌率均低于 5%；升阶和交换按新稀有度计算。
• 刺刺耳皮丘不可交换、每档只保留一只。若已有多只，保留最强的一只，其余以及重复孵化的蛋转为家族经验。

## 🗺️ 冒险与团体战
• 卡洛斯御三家可在野外以 2–3% 的概率遇到：白天的 2 号道路遇到哈力栗，晴天的白檀森林遇到火狐狸，下雨的 3 号道路遇到呱呱泡蛙。
• 从 12 月 10 日起，卡洛斯团体战随当日主题轮换，并略微降低少数首领的难度。
• 对手每倒下一只宝可梦，只会灰掉一颗球。城镇的特殊遭遇恢复为单只，不再误成五只的群聚对战。
• 在传说区域或与卡比兽对战时全队倒下，离线收益卡会正确计作战败。打开对战塔页面即可领取阶段奖励蛋，不必等当前挑战结束。

## 🦋 图鉴与盒子
• 「最近捕获」只记捕获，不再计入进化或超级进化，异色视图有独立列表。盒子、培育屋搜索恢复即时更新，盒子渲染与喂糖更流畅。

## 💾 线上存档
• 线上版的软盘按钮确认后上传存档，主要用于换设备，每小时可用一次。修复 iPhone 多次切回再退出时未同步的问题。

## 📱 手机
• 修复对战塔、宝可方块首领页面偶尔无法滚动的问题；推荐队伍不再撑宽选择面板。安卓战斗不会带动整页晃动，iPhone 滚动对战塔或游戏城时不再跳动。

感谢反馈！可在 Discord 的问题反馈频道，或手机「选项 › 社区 › 报告问题」提交问题。`
    },

    {
      key: "v0.6.2 ·",
      title: "✨ v0.6.2 · 新内容",
      md: `
本次更新允许已升阶的宝可梦超级进化，为传说宝可梦的超级形态新增「至尊」稀有度，并修复 v0.6.1 后反馈的问题。

## 💎 超级进化
• 已升阶的宝可梦超级进化后会保留阶级；非传说的超级形态也可通过「取回超级石」还原，保留阶级并归还超级石。
• 超级形态继承物种稀有度，最低为不常见，并使用对应稀有度的宝石升阶。超级暴鲤龙、超级波士可多拉、超级电龙、超级大钢蛇、超级胡地、超级耿鬼和超级黑鲁加最低为稀有。
• 新增至尊稀有度：||超级超梦 X/Y、超级拉帝亚斯、超级拉帝欧斯、超级烈空坐、超级蒂安希、原始盖欧卡和原始固拉多||。这些形态只能用至尊宝石升阶。
• 此前给非至尊超级形态升阶用掉的至尊宝石（原蛋白石）会全部退回。对应个体保留等级，阶级归零，之后改用各自稀有度的宝石升阶。
• 超级石略微变稀有。差不多娃娃在培育屋见证 25 次孵化即可获得对应超级石（原为 100 次）；找到石头前，它只照看孵化、不自己产蛋。已达标的玩家更新后首次切换页面时会领取奖励。
• 未解锁的目标型超级石会显示进度：差不多娃娃看孵化数、巨金怪看对战塔纪录、V 阶目标看该物种最高阶级。
• 超级形态详情和至尊徽记增加珠光效果，传说星标不再播放动画。

## ⛏️ 地下通道
• 蛋白石改称至尊宝石，超级晶洞改称至尊晶洞。至尊宝石只用于至尊超级形态，保留超能力、格斗、龙、飞行、水、地面、火、岩石、妖精九种属性；已有其他属性的会随机转换。
• 暂停由传说宝石合成至尊宝石，未来会以不同属性混合的方式回归。柜台提供你已拥有的至尊形态之一所需属性的宝石。
• 远征返回不再遗失队员；在不同设备接续游玩不再重复扣同一天的远征次数。

## 🦋 形态与图鉴
• 粉蝶蛹或小狮狮抽到已拥有的花纹或性别时，会改试本区下一种花纹或另一性别。全都拥有才会暂停，个体详情会显示预计进化形态。
• 持有物种任一非超级形态即计入物种与地区图鉴，各形态仍保留独立格子。「最近捕获」显示每次捕获，不只显示初次捕获。
• 达摩模式达摩狒狒使用自己的特殊招式列表：念力、烧尽、自我激励、火焰旋涡、精神冲击、神通力、吵闹、喷射火焰、精神强念、大字爆炎、真气弹。
• 多丽米亚在详情里更换造型后，盒子会立即更新。

## 🏆 冒险与联盟
• 卡洛斯联盟训练家的经验倍率由 1.5 调为 2，与合众一致；名人堂会居中显示队伍，等级上限标在提供该上限的章节上。
• 离开冒险页时进行中的联盟战不会丢失，返回后按离开时间补算。精英、传说区域、精英联盟、战败及团体战未掉超级石的结果横幅即使在 ×3 也至少显示 1.6 秒。
• 12 月 7 日前领取的精英阶段奖励标明已领取。错过的异色统计不再计入传说区域的投球。

## 🎒 背包与战斗
• 独立地区在通关联盟前只使用自己的背包，不能与已连通地区混用；战斗中的异色传说恢复大立绘。
• 手机上宝可方块首领的「更换」与「攻击」并排放在底部；无法交换的异色宝可梦不再显示交换倒计时。
• 宝可梦详情连续喂糖更流畅。打开全屏面板时底页不再一起滚动；iPhone 收起键盘后底部标签栏恢复原位。

感谢反馈！可在 Discord 的 #bugs 论坛或手机「选项 › 社区 › 报告问题」提交问题。`
    },

    {
      key: "v0.6.1 ·",
      title: "✨ v0.6.1 · 新内容",
      md: `
本次更新新增雌性形态、地下通道柜台的欧泊，以及每日轮换的 ||朋友狩猎区||，并修复 v0.6.01 后反馈的问题。

## 🦋 形态
• 高傲雉鸡、轻飘飘、胖嘟嘟和 ||火炎狮|| 新增独立的雌性形态。野外、孵化和进化时雌雄各半；雌性轻飘飘会进化为雌性胖嘟嘟。
• v0.6.0 已为多个地区补入刺刺耳皮丘、晴天形态樱花儿、蓝条纹野蛮鲈鱼、达摩模式达摩狒狒和雌性超能妙喵等形态。

## 🌿 冒险
• ||朋友狩猎区|| 每日轮换一种属性，18 种属性依次出现；当天的宝可梦按昼夜和天气分布，章节详情会显示当天属性。
• 在 ||卡洛斯|| 败给章节首领 ||超级大嘴娃、超级班基拉斯||，现在会和道馆战一样计为战败。不再让首领逃走并在未拿到石头时开放下一章。
• 战败返回宝可梦中心后，场景和队伍色彩会正常恢复。

## 💎 超级进化
• 在超级形态详情里选择「取回超级石」，可变回原形态并归还石头。已升阶、在培育屋、地下通道或交换中的超级形态不能这样操作。
• 从超级石页面发起的进化也遵循冒险队伍只能有一只超级形态的规则。
• 超级呆壳兽恢复专用立绘。

## ⛏️ 地下通道
• 超级进化开启后，柜台每次刷新最多出现一颗欧泊，需 5000 地质碎片，属性来自你已有的超级形态。
• 探险中，闪光宝可梦保留闪光图鉴加成。
• 从其他设备接续时，不再展示服务器不接受的剩余探险次数。

## ⭐ 传说
• ||哲尔尼亚斯|| 的愤怒招式由大地掌控改为能造成伤害的月亮之力。专属区域已重新平衡，最常用队伍榜重新计数。
• 若传说的愤怒招式不能命中，战报会说明免疫和替换招式，例如班基拉斯免疫精神冲击，超梦改用波导弹。

## 💾 存档
• 修复电脑短时游玩后退出，没有把进度同步到手机的问题。
• 在线存档方块显示上次上传时间。游戏会定期且在离开时保存。
• iPhone 即使页面被 iOS 关闭也会补算离开时长；未及时展示的「欢迎回来」会在下次启动显示。

## 🧭 界面
• 属性气泡恢复原样：先显示攻击，再显示防御；详情卡上每个属性有自己的气泡。
• 宝可梦详情卡里，横滑家族条会滚动列表，不再误切宝可梦。
• 手机的宝可方块首领面板底部始终显示「攻击」按钮。

感谢各位反馈！可在 Discord 的 #bugs 板块，或手机「选项 › 社区 › 报告 bug」提交问题。`
    },
    {
      key: "v0.6.01 ·",
      title: "🐛 v0.6.01 · 修复",
      md: "" + '\n' + "本次修复处理 v0.6.0 发布以来反馈的问题，并为超级石加了几处便利。" + '\n' + "" + '\n' + "## 💎 超级石" + '\n' + "• 博士的研究室再次进入时不再多给一颗喷火龙石。通过这种方式多拿的喷火龙石会从你的存档里移除一次；已经用掉的石头绝不回收。" + '\n' + "• 放生超级进化形态会归还它的超级石，可以再次使用。修复前已放生过的，下次读档时石头会自动回来。" + '\n' + "• 在 ||卡洛斯||，在该地区联盟通关之前，本地区找到的石头只能用在它的宝可梦身上；其它宝可梦显示为灰色，并注明原因。" + '\n' + "• 地下通道：超级进化开启后，同属性的 3 颗传说宝石可融合为 1 颗同属性欧泊。" + '\n' + "• 收藏 › 超级石 保持可见，在超级进化开启前用锁锁住。" + '\n' + "• 详情页里，家族中单独一只超级形态现在与其它同样大小显示。" + '\n' + "• 超级形态学会本进化线的全部招式：超级妙蛙花找回污泥炸弹与终极吸取，超级喷火龙 X 找回龙爪与闪焰冲锋。" + '\n' + "" + '\n' + "## 🌿 冒险" + '\n' + "• 已进化的野生宝可梦不再以低于进化等级出现：例如 ||卡洛斯|| 早期不会再出现 Lv.8 的暴鲤龙。" + '\n' + "• 不再出现最终进化形态的群聚对战。" + '\n' + "• 低等级野生宝可梦给的经验更多（Lv.2 时 ×3，之后逐级递减到 Lv.10），所有地区都生效。" + '\n' + "• ||基格尔德细胞|| 只有在捕获 ||哲尔尼亚斯与伊裴尔塔尔|| 之后才会掉落。" + '\n' + "• 超出家族空位的捕获会转化为该家族的经验，即使是尚未拥有的物种；图鉴仍然计入。" + '\n' + "• 旧版本页面把在 ||卡洛斯|| 捕获的宝可梦误归到关都的，读档时会回到 ||卡洛斯||；之后请把它们放回队伍。" + '\n' + "• 花蓓蓓、花叶蒂、花洁夫人改为分段学招式：月亮之力 Lv.46（花洁夫人原本 Lv.10 就有），另外终极吸取 Lv.36、能量球 Lv.54。" + '\n' + "" + '\n' + "## 🎰 游戏城" + '\n' + "• 推币机在 ||卡洛斯|| 联盟通关后开放。" + '\n' + "" + '\n' + "## 🧭 界面" + '\n' + "• 在线存档方块上的软盘图标回来了，状态与提示气泡都保留。" + '\n' + "• 电脑或队伍中宝可梦的详情页：悬停属性会重新显示弱点与抗性，然后是它招式的效果。" + '\n' + "• 家族 / 进化条比详情页宽时，可以横向滚动。" + '\n' + "• 消耗品：最后一颗用掉的树果仍保留格子，显示 ×0 与剩余时间。" + '\n' + "• 交换 › 闪光：三种稀有度的当日计数器各自一行。" + '\n' + "• 重绘过的外观（Max 等）在所有地方都用新立绘，包括战斗。" + '\n' + "• 形态在外观条件里按物种计：彩粉蝶无论什么花纹都能解锁 ||紫罗兰||。" + '\n' + "" + '\n' + "感谢你的反馈！报告 bug：Discord 的 #bugs 版块，或在手机 选项 › 社区 ›「报告 bug」。"
    },
    {
      key: "v0.6.0 ·",
      title: "🗺️ v0.6.0 · 新地区",
      md: "" + '\n' + "本版开放第六个地区 ||卡洛斯||，带来超级进化、群聚对战、每周二的传说超级团体战，以及游戏城的推币机；同时重做稀有度、闪光交换、反作弊处罚、精英与地下通道，并把「团体战」标签改为「活动」。" + '\n' + "" + '\n' + "有些改动会触及习惯：这类改动都附一行「为什么」，说明我们在追求什么。" + '\n' + "" + '\n' + "## 🗺️ 新地区：||卡洛斯|| 一览" + '\n' + "• 第六个地区，排在第五地区联盟之后：72 只新宝可梦、8 个道馆、联盟，以及联盟之后的后续内容。" + '\n' + "• 超级进化：84 颗超级石（42 种超级形态，各有普通石与闪光石）、冒险中的超级首领、旧地区的超级团体战，以及每周一次的传说超级团体战。" + '\n' + "• 群聚对战：一次 5 只野生宝可梦，所有地区都有，每倒下 1 只就捕 1 只。" + '\n' + "• 新的传说与幻之宝可梦，各有自己的区域。" + '\n' + "• 可捕获的闪光传说：每个传说区域的精英 V 之后，以及每次传说超级团体战的终点。" + '\n' + "• 战斗塔：||卡洛斯|| 的宝可梦加入它的楼层。" + '\n' + "• 新形态，包括按你所在时区决定的彩粉蝶。" + '\n' + "• 游戏城的推币机，以及最深到 1000 层的地下通道。" + '\n' + "• 它的外观、边框与像素徽章。" + '\n' + "" + '\n' + "## 💎 超级进化" + '\n' + "• 超级形态有自己的稀有度「超级」。它的属性宝石叫欧泊：升超级阶靠它们。" + '\n' + "• 超级进化的流程与进化相同、条件也相同：一颗超级石会真正把宝可梦变形。已经升过阶的宝可梦不能超级进化 —— 请从 0 阶的宝可梦开始。" + '\n' + "• 闪光石只对闪光宝可梦有效，普通石只对普通宝可梦有效。" + '\n' + "• 每队只能有一只超级形态。超级形态不能交换。" + '\n' + "• 每种超级形态给它的家族 +1 个空位：你可以留着已经升阶的那只，再把同种的另一只超级进化。" + '\n' + "• 图鉴下方新增「收藏」菜单：超级石盒（每颗石头都有线索）、外观、边框、动画与成就。" + '\n' + "• 4 颗石头在冒险中获得，其余的在本地区联盟之后：自己找它们藏在哪。" + '\n' + "" + '\n' + "## ⚡ 超级团体战" + '\n' + "• 本地区联盟通关后，在之前各地区章节里、特定天气下会出现超级团体战。首领不能捕获，但可能留下它的石头。" + '\n' + "" + '\n' + "## 🔥 传说超级团体战" + '\n' + "• 每周二，一只传说超级形态，像精英一样一层层挑战（本地区联盟之后）。路上有：它的捕获、欧泊与一个动态边框。终点：捕获它的闪光版本。" + '\n' + "• 第一次在 12 月 15 日（周二）。" + '\n' + "" + '\n' + "## 🐝 群聚对战" + '\n' + "• 进入该地区后，野生遭遇可能是群聚对战，所有地区通用：一次 5 只同种宝可梦。" + '\n' + "• 群聚对战里每倒下 1 只就捕 1 只。" + '\n' + "• 新树果：石榴果（Baie Grena）让群聚对战概率翻倍。" + '\n' + "" + '\n' + "## 🦋 形态" + '\n' + "• 彩粉蝶：花纹取决于你所在的时区（按设备时区，不上传任何数据）。其它花纹靠交换获得。" + '\n' + "• 多丽米亚按口味改变造型，南瓜精有 4 种大小，好啦鱿要倒过来进化。" + '\n' + "• 旧物种的新形态待你发现。" + '\n' + "• 所有形态都能像它们的物种一样交换，并沿用其稀有度。" + '\n' + "" + '\n' + "## ⭐ 传说" + '\n' + "• 新的传说与幻之宝可梦，各自在专属区域，按各自条件解锁，有自己的动画与精英层。" + '\n' + "" + '\n' + "## 🏆 精英（所有地区）" + '\n' + "• 奖励：I 到 IV 层各给一颗传说宝石（III 层给第二属性的那颗），V 层给边框。III 层不再给边框；已获得的保留。" + '\n' + "• 精英 V 之后新增 ✦ 层：以闪光形态挑战该区域传说，然后以团体战捕获。每颗球 1%，不吃树果、没有进度条，每只传说只有一次。" + '\n' + "• 每个区域的精英进度从 I 层重新开始。已领取的奖励保留，每层只奖励一次。" + '\n' + "为什么：现在每层都有自己的奖励。从 I 层重启，所有人都能享受新刻度，包括已经全部完成的人。" + '\n' + "• 超出最高层的层数各计 1/10。" + '\n' + "• 精英详情页与选队处的「推荐宝可梦」：点一下即可加入你最强的那只。" + '\n' + "• 精英联盟：每队只能一只传说，不能「优化」。" + '\n' + "• 传说的反击与怒气始终命中目标。" + '\n' + "• 16 个传说区域的捕获战斗重新调整：超梦、凤王、洛奇亚、固拉多、由克希、艾姆利多、帝牙卢卡、帕路奇亚、席多蓝恩、烈空坐、两只谢米，以及代欧奇希斯的各形态。" + '\n' + "" + '\n' + "## 🎲 活动" + '\n' + "• 「团体战」标签现在叫「活动」。" + '\n' + "• 每个横幅（闪光团体战、工厂、塔、宝可方块首领……）都在侧边面板中打开，位于首页上方。闪光团体战卡片有新外观。" + '\n' + "• 新地区在它的联盟通关后，加入当日闪光团体战的抽签。" + '\n' + "• 团体战：如果你已经有首领的闪光，抽签揭晓时就会显示「已拥有」并附一个精灵球。" + '\n' + "" + '\n' + "## 🎰 游戏城" + '\n' + "• 本地区游戏城在第 5 枚徽章后开放，含奖品与弹珠机第 5 档。" + '\n' + "• 新机器：推币机。" + '\n' + "" + '\n' + "## ⛏️ 地下通道" + '\n' + "• 每天最多 10 次探险（原 12 次），每次收益 ×1.2。" + '\n' + "为什么：一整天的收益不变，但要派出的次数更少。" + '\n' + "• 派出探险需要登录。" + '\n' + "• 最深到 1000 层（原 500 层）。" + '\n' + "• 从 100 层起，对手有能力阶（金色显示）：I 阶在 150 层前逐渐出现，II 阶到 200 层，依此类推到 350 层的 V 阶。它们取代了以前隐形的强度增长；350 层之后，对手仍会每层继续增强。" + '\n' + "• 从 250 层起，每层的野生战斗越来越多，到 400 层起每层最多 3 场。" + '\n' + "• 本地区联盟之后，深处会出现新的晶洞：超级晶洞。" + '\n' + "" + '\n' + "## 🫐 树果" + '\n' + "• 新树果：樱桃果（Baie Ceriz）只让「普通」稀有度出现；活力果（Baie Remu）让「较常见」翻倍（3 枚徽章起）。两种都在战斗塔柜台（40 PC）。" + '\n' + "• 蕉香果（Baie Nanab）现在让「稀有」翻倍。" + '\n' + "• 蔓莓果（Baie Framby）不再产出；背包里已有的保留。" + '\n' + "" + '\n' + "## 💠 稀有度" + '\n' + "为什么：稀有度决定闪光交换。它必须说真话：稀有的闪光真的应该难获得，容易找到的物种应该能简单交换。" + '\n' + "• 物种的稀有度现在跟着「难不难找到」与「强不强」。进化形态永不比前形态更不稀有。初始宝可梦、化石、准传说、百变怪、粉香香、绵绵泡芙与任务宝可梦仍然是稀有。" + '\n' + "• 很多物种下调，它们的闪光交换价值也随之下降：" + '\n' + "• 稀有 → 较常见：巴大蝶、大针蜂、大比鸟、尼多后、尼多王、皮可西、九尾、霸王花、哥达鸭、风速狗、蚊香泳士、胡地、怪力、大食花、毒刺水母、隆隆岩、烈焰马、嘟嘟利、臭臭泥、耿鬼、椰蛋树、大舌头、袋兽、宝石海星、魔墙人偶、迷唇姐、肯泰罗、暴鲤龙、伊布、叉字蝠、电龙、美丽花、蚊香蛙皇、毽子棉、果然翁、大钢蛇、千针鱼、圈圈熊、巨翅飞鱼、盔甲鸟、黑鲁加、刺龙王、顿甲、狩猎凤蝶、毒粉蛾、乐天河童、狡猾天狗、大王燕、大嘴鸥、脱壳忍者、爆音怪、波士可多拉、雷电兽、吼鲸王、沙漠蜻蜓、七夕青鸟、月石、太阳岩、念力土偶、诅咒娃娃、风铃铃、阿勃梭鲁、帝牙海狮、古空棘鱼、姆克鹰、音箱蟀、伦琴猫、罗丝雷朵、结草贵妇、绅士蛾、蜂女王、双尾怪手、梦妖魔、乌鸦头头、青铜钟、聒噪鸟、河马兽、龙王蝎、玛狃拉、自爆磁怪、超甲狂犀、巨蔓藤、电击魔兽、远古巨蜓、天蝎王、象牙猪、大朝北鼻、黑夜魔灵、长毛狗、花椰猴、爆香猴、冷水猴、高傲雉鸡、庞岩怪、心蝙蝠、修建老匠、蟾蜍王、投摔鬼、打击鬼、保姆虫、蜈蚣王、流氓鳄、哥德小姐、人造细胞卵、双倍多多冰、齿轮怪、水晶灯火灵、冻原熊、赤面龙、劈斩司令。" + '\n' + "• 稀有 → 普通：大葱鸭、大岩蛇、蔓藤怪、电击兽、长尾怪手、黑暗鸦、梦妖、信使鸟、惊角鹿、图图犬、大奶罐、勾魂眼、大嘴娃、野蛮鲈鱼、象征鸟。" + '\n' + "• 较常见 → 普通：蛋蛋、蜻蜻蜓、麒麟奇、天蝎、狃拉、熊宝宝、戴鲁比、小小象、落雷兽、煤炭龟、猫鼬斩、饭匙蛇、结草儿、三蜜蜂、钳尾蝎、雪笠怪、火红不倒翁、喷嚏熊、泥巴鱼、驹刀小兵、铁蚁。" + '\n' + "• 另一些上调：大舌贝、拉鲁拉丝、正电拍拍、负电拍拍、电萤虫、甜甜萤、变隐龙、樱花宝、圆蝌蚪、虫宝包、麻麻小鱼、功夫鼬、毛头小鹰、秃鹰丫头升为较常见；土龙弟弟、懒人獭、过动猿、沙铃仙人掌升为稀有。" + '\n' + "" + '\n' + "## 🔄 交换" + '\n' + "• 当天的闪光交换按稀有度计数：1 只稀有、2 只较常见、2 只普通。每通过第 2、4、6 个地区的联盟，各 +1 只普通，最多 5 只。以前是每天 3 只，不分稀有度。" + '\n' + "为什么：我们希望普通的闪光能容易流通，帮大家补全图鉴，而稀有的仍然是值得认真对待的交换。" + '\n' + "• 某个稀有度当天用完后，只有该稀有度的挂单会暂停，其它继续在线。" + '\n' + "• 闪光标签显示三个当日计数器，电脑与手机都一样。" + '\n' + "• 挂单保留 6 小时（原为一整天）。" + '\n' + "为什么：几乎所有被接受的挂单都在前 6 小时内成交。这样展示的都是还在线的玩家的挂单。" + '\n' + "• 已被别人接下的挂单会显示「太迟了，别的玩家更快！」。" + '\n' + "• 新地区与其它地区分开时，交换得到的宝可梦会进入你给出的那只所在的一侧，不论物种。" + '\n' + "" + '\n' + "## ✨ 闪光图鉴" + '\n' + "• 你的闪光宝可梦按本地区闪光图鉴完成度每 10% 获得 +2% 属性，最高 +20%（原为固定 +10%）。传说、幻之与任务宝可梦不计入这个图鉴。" + '\n' + "为什么：这个加成奖励的是收集，不是竞争。它随你在一各地区集齐的不同闪光物种数增长，而不是某一只宝可梦。玩家之间没有排行：它只服务于你自己的冒险。" + '\n' + "" + '\n' + "## 🖼️ 边框与外观" + '\n' + "• 本地区的外观、边框与像素徽章。前两个地区的徽章也重绘了。" + '\n' + "• 战斗塔：新的每周领头人，以及他们的外观奖励。" + '\n' + "• 训练家名片：4 个新头像，水舰队与熔岩队的干部。" + '\n' + "• 首页改用新地区的配色与宝可梦。" + '\n' + "" + '\n' + "## 👥 队伍" + '\n' + "• 酋雷姆（普通形态）可以再次与莱希拉姆、捷克罗姆同队。只有合体形态仍然分开：白酋雷姆永不与莱希拉姆同队，黑酋雷姆永不与捷克罗姆同队。" + '\n' + "• 队伍卡片是方形的：每只宝可梦完整居中，名字与等级各占一行。大屏一行 6 只，平板 3 只，手机 2 只。大型宝可梦不再被裁掉。" + '\n' + "" + '\n' + "## 🧭 体验优化" + '\n' + "• 交换：当天闪光交换用完也可以继续浏览挂单，横幅会显示距下一次的时间。" + '\n' + "• 宝可梦详情：长按超级糖果可以连续喂多颗，松手即停。" + '\n' + "• 图鉴：「进化」里点家族中的其它阶段可以打开它的详情。" + '\n' + "• 图鉴：在宝可梦详情页，属性会打开一个合并两种属性的气泡：真实的弱点与抗性（含 ×4 与 ×0.25），然后是这些属性招式的效果。" + '\n' + "• 属性气泡：新外观，属性名在上方，用它的颜色。" + '\n' + "• 培育屋：每只寄养的宝可梦显示等级与经验条，升级时有小动画。" + '\n' + "• 商店 › 出售：输入要卖的数量，或点「全部」卖出全部库存。" + '\n' + "• 地下通道 › 宝石袋：每颗宝石按属性顺序保留位置。用尽的宝石以灰色 ×0 显示。" + '\n' + "• 手机：冒险场景铺满整屏宽度。" + '\n' + "• 顶栏：保存按钮改为在线存档指示灯。点它可查看状态，或在登录失效时重新登录。" + '\n' + "• 选项与更新日志：滚动时标题固定在顶部。" + '\n' + "• 当某个地区联盟后有后续内容时，通关最后一章会像击败冠军后一样打开前往下一地区的窗口。" + '\n' + "" + '\n' + "## 🐛 修复" + '\n' + "• 合众徽章：日文、中文、韩文下名称不再重复「徽章」，德文下不再重复「Orden」。" + '\n' + "• 战斗塔：电脑里有多只阿尔宙斯形态时，阿尔宙斯会在一个位置、一条血条上，针对每个对手变成最合适的形态。" + '\n' + "• 升阶：动画会显示每一颗给出的宝石，即使属性不同。" + '\n' + "• 游戏城：属性曲线第一次打开就按正确大小显示。" + '\n' + "• 团体战：联盟获胜后，当天抽签不再卡到午夜。" + '\n' + "• 冒险：联盟房间图片加载慢时不再一直黑屏。" + '\n' + "• 训练家入场时打开队伍或电脑不再卡死画面。" + '\n' + "• 圣诞礼物：因网络中断丢失的礼物会在下次打开时补发。" + '\n' + "• 图鉴：闪光视图不再拖慢战斗。" + '\n' + "• 队伍：白酋雷姆与黑酋雷姆不能再同时与莱希拉姆或捷克罗姆并存。" + '\n' + "• 交换：当日交换次数在交换后立即刷新。" + '\n' + "• 离线：剧情里等待中的礼物不再阻塞离线时间，章节会照常推进，像面对道馆首领时一样。" + '\n' + "• 地下通道：用「全部打开」开过的晶洞不再卡到重载。" + '\n' + "• 游戏城：从老虎机或商店回到弹珠机时，发射的弹珠不再一次全部落下。" + '\n' + "• 形态区域：战斗中跨周会结束战斗，而不是又给出上一周的形态。" + '\n' + "• 安卓：关闭「玻璃效果」或「动态天气」时，阳光不再拖慢动画。" + '\n' + "• 地图：尚未开放的地区会给出正确的解锁地点。" + '\n' + "" + '\n' + "## 🎨 表情包大赛" + '\n' + "• 感谢大家的表情包！所有投稿都进入了 Discord。三位获奖者 **Mr Suckle**、**WhiteKing** 与 **GabrielTM** 获得**画师皮卡丘**：一只手持画笔的独特皮卡丘，已发放到他们的存档。" + '\n' + "" + '\n' + "## 🛡️ 反作弊与处罚" + '\n' + "• 作弊指对游戏或存档的任何修改，不只是宝可梦：道具、金钱、代币、宝石、进度…… 替你玩游戏或提前读取抽签结果的工具也算。" + '\n' + "• 确认存档中存在作弊：存档清零，账号保留。第二次，或已清除的存档再次出现，永久封禁。" + '\n' + "• 有疑问不会处罚你：涉及的宝可梦留在你的存档里，只是不能交换。" + '\n' + "• 通过交换收到的作弊宝可梦留在你那里，不受处罚；只是不能再转出。你主动把它挂上交换则算作弊。" + '\n' + "• 用真实货币买卖宝可梦（RMT）仍然直接封禁，且只在证据充分时处理。卖家因 RMT 被封时，所有与他交换过的人都会失去从他那里收到的宝可梦：买和卖一样有害。" + '\n' + "• 在 Discord 或社交媒体上炫耀作弊，会被 Discord 与游戏同时封禁。" + '\n' + "• Discord 新增 #🚨-exploit-rmt 版块：用小表单在私密帖子里举报漏洞、RMT 或作弊。被举报的玩家永远不会知道是谁举报的。" + '\n' + "• 申诉处罚：新增 #⚖️-appeals 版块，一个表单，每个账号一次。被清零的存档会保留：如果是误判就还给你。" + '\n' + "为什么：这是你们在投票里选的（800 多票，81% 支持给第二次机会）。目的是保护交换与诚实游玩的玩家，不是惩罚一次失误。" + '\n' + "" + '\n' + "报告 bug：Discord 的 #bugs 版块，或在手机 选项 › 社区 ›「报告 bug」。"
    },
    {
      key: "v0.5.221 ·",
      title: "🐛 v0.5.221 · 修复",
      md: "" + '\n' + "本次修复解决多台设备游玩时圣诞礼物丢失的问题。" + '\n' + "" + '\n' + "## 🎄 圣诞礼物" + '\n' + "• 在一台设备上打开的礼物，如果在上传存档前又在另一台设备打开游戏，可能会在你的存档里缺失：当天显示为已开，却什么都没给。现在打开的礼物会立刻发到服务器。" + '\n' + "• 这样丢失的礼物会补发：打开圣诞礼物横幅，缺失的那天会在那里等你。" + '\n' + "• 回应在途中丢失的礼物（打开时断网）也会以同样方式补发。" + '\n' + ""
    },
    {
      key: 'v0.5.22 ·',
      title: '✨ v0.5.22 · 圣诞礼物',
      md: '\n这一版开启圣诞礼物，并修了两个 bug。\n\n'
        + '## 🎄 圣诞礼物\n'
        + '• 12 月 6 日到 25 日，每天巴黎时间午夜，团体战页面顶部横幅会有一个礼物等你。\n'
        + '• 点礼物即可打开：超级糖果、经验糖、代币、宝可元、宝可方块……某些天还会是一枚冬季闪光蛋。\n'
        + '• 蛋会立刻孵出一只冬季主题（冰、雪、圣诞）的闪光宝可梦，来自你已经到达的地区，优先挑你还没有闪光的家族。它可以像其它闪光一样交换。\n'
        + '• 错过的日子不会丢：它的礼物可以一直开到 12 月 31 日。\n'
        + '• 12 月 25 日留了一份惊喜。\n'
        + '• 打开礼物需要登录。（离线版：礼物改由本地发放，无需登录，规则与上面一致。）\n\n'
        + '## 🐛 修复\n'
        + '• 宝可方块首领：攻击中切回游戏标签页，反击条会从原处继续，不再卡住不动。\n'
        + '• 新游戏：选择第一只宝可梦现在紧接在大木博士之后出现。\n'
    },
    {
      key: 'v0.5.212 ·',
      title: '🐛 v0.5.212 · 修复',
      md: '\n这一版可以把游戏当应用安装、重画了队伍卡片，并修了六个 bug。\n\n'
        + '## 🧭 体验优化\n'
        + '• 标题页：「安装应用」按钮，从主屏幕全屏游玩。电脑与安卓（Chrome、Edge）一点即开安装；iPhone、iPad 和其它浏览器会弹窗给出对应步骤。\n'
        + '• 队伍：卡片恢复方形，宝可梦完整居中，名字与等级各占一行。大屏一行六只，平板三只，手机两只。\n'
        + '• 选项与更新日志：滚动时标题固定在顶部。\n'
        + '• 已被别人接下的交换邀约显示「太迟了，别的玩家更快！」。\n\n'
        + '## 🐛 修复\n'
        + '• `||白色酋雷姆||` 与 `||黑色酋雷姆||` 不能再同时进队伍。\n'
        + '• 当日闪光交换次数在交换完成后立即刷新。\n'
        + '• 分开游玩多个地区时，交换得到的宝可梦会进入与给出的那只相同的一侧（`||合众||` 或对应地区）。\n'
        + '• 长按类操作（糖果等）在手指松开时立刻停止，即使松在按钮外。\n'
        + '• 地下通道：用「全部打开」开过的晶洞不再卡到重载。\n'
        + '• 团体战：换日时页面不再循环刷新（曾让浏览器变慢）。\n'
    },
    {
      key: 'v0.5.21 ·',
      title: '✨ v0.5.21 · 新内容',
      md: '\n这一版可以用两种宝石混合支付升阶费、让任务宝可梦在培育屋繁殖，重做了「找到两个存档」窗口，并修了三个 bug。\n\n'
        + '## ✨ 新内容\n'
        + '• 升阶：双属性宝可梦可以用两种宝石混合支付（例如快龙 II 阶 = 1 颗龙之宝石 + 1 颗飞行宝石），用 - / + 逐个挑选。\n'
        + '• 培育屋：花岩怪、洛托姆及其各形态在完成各自任务后可以繁殖。洛托姆某形态的蛋会孵出同一形态。\n'
        + '• 洛托姆及其形态在完成任务后野外出现率更高：符合条件的遭遇里约 5%（原为 1%）。\n\n'
        + '## 🧭 体验优化\n'
        + '• 「找到两个存档」窗口更清楚：显示每份存档的最后游玩时间，落后项标红，默认勾选进度更靠前的那份，保留较落后的一份之前会先确认。\n'
        + '• 宝可梦详情：按钮改名为「升阶」，等级到 100 会自动点亮，不需要重新打开详情。\n\n'
        + '## 🐛 修复\n'
        + '• 共平与鸣依现在会正常显示在训练家头像框（顶栏、名片）。\n'
        + '• 宝可梦的阶数在战斗中的队伍栏上会立即刷新。\n'
        + '• 动态不再播报「已被另一台设备覆盖的那份存档」的捕获记录。\n'
    },
    {
      key: 'v0.5.20 ·',
      title: '✨ v0.5.20 · 新内容',
      md: '\n这一版加入共平与鸣依的外观、培育屋的第二只百变怪、可交换的任务宝可梦闪光，并修了三个 bug。\n\n'
        + '## ✨ 新内容\n'
        + '• 新外观：共平与鸣依（黑2 / 白2 的主角），和希尔巴 / 艾莉丝一样，到达 `||合众||` 后解锁。\n'
        + '• 培育屋：百变怪现在**固定有两个位置**，不需要开「+1 基础形态」。第一只百变怪负责产蛋；第二只按普通亲本工作：产百变怪的蛋，并给自己的家族加经验。\n'
        + '• 交换：任务宝可梦（花岩怪、洛托姆及其形态、燃烧虫、牙牙及进化）的**闪光**，现在可以在两个都完成了该任务的训练家之间交换。洛托姆每种形态各自要求自己的任务。普通版本仍然不能交换。\n'
        + '• 交换：闪光百变怪暂时不能交换（官方正在给它准备惊喜）。\n'
        + '• 战斗塔：闪光蛋会先挑一个你还没有闪光的家族，再挑一个你还没有闪光的种类，最后挑一个不会变成家族经验的种类。\n\n'
        + '## 🐛 修复\n'
        + '• 培育屋（电脑 / 平板）：把宝可梦拖到屏幕上方的培育位不生效，现在会正确进入（培育屋满时顶替一只）。\n'
        + '• 地下通道「明亮」主题：叠加在场景上的主题与「出发：层数」菜单重新清晰可读。\n'
        + '• 在禁止读取图片的浏览器（LibreWolf、强化追踪保护）上，战斗立绘不再显示成模糊的马赛克方块。\n'
    },
    {
      key: 'v0.5.192 ·',
      title: '🐛 v0.5.192 · 修复',
      md: '\n这一版修了 Discord 上反馈的三个问题（含艾路雷朵的招式），并改了蛋孵化的方式。\n\n'
        + '## 🐛 修复\n'
        + '• `||艾路雷朵||` 更早学会自己的招式：扫堂腿 Lv.29、劈开 Lv.37、精神利刃 Lv.42（之前学不到）、瓦割 Lv.47、意念头锤 Lv.51、近身战 Lv.62。此前瓦割要 Lv.69、意念头锤 Lv.73、近身战 Lv.78。另外它保留奇鲁莉安的全部招式。\n'
        + '• 战斗塔：逛过商店之后，`‹` 返回按钮恢复正常。\n'
        + '• 选择队伍：你在糖球工厂等地方选的排序，重新打开窗口时会保留。\n\n'
        + '## 🥚 蛋\n'
        + '• 存档绑定了账号时，孵蛋改由服务器处理。离线状态下，已到时间的蛋会等你回到线上再孵。\n'
    },
    {
      key: 'v0.5.1921 ·',
      title: '🐛 v0.5.1921 · 修复',
      md: '\n这次修复上一版更新后图片不显示的问题。\n\n'
        + '## 🐛 修复\n'
        + '• 部分玩家在上次更新后，宝可梦图片和图标不再显示。现在恢复了。如果还有破图，重新加载页面即可。\n'
    },
    {
      key: 'v0.5.191 ·',
      title: '🐛 v0.5.191 · 修复',
      md: '\n这一版修了 Discord 上反馈的一批问题，让宝石更容易分辨，也让一种稀有蛋更好找。\n\n'
        + '## 🐛 修复\n'
        + '• 团体战：即使关掉捕获动画，捕获失败时捕获率也会继续显示。\n'
        + '• 团体战：好友从你这里得到的增援，现在是你最近那次团体战的这两只宝可梦，不再是旧队伍。\n'
        + '• 章节天气：点天气窗口里的宝可梦会直接打开它的详情页。\n'
        + '• 培育屋：电脑（PC）里的宝可梦恢复了稀有度底色。\n'
        + '• **离线收益：手机先恢复画面、后恢复网络时，离线期间的时间不会再被吞掉。**\n'
        + '• 结草儿（沙衣 / 垃圾衣）和其他种类一样计算：一旦拥有，交换板上不再算「待获取」，第二只变成家族经验，除非开了「+1 基础形态」。\n'
        + '• 在西班牙，足球比赛期间部分网络被屏蔽时，游戏也能正常加载了。\n\n'
        + '## 🧭 体验优化\n'
        + '• 宝石现在带属性符号：为色盲玩家考虑，不靠颜色也能分辨。\n'
        + '• 孵化箱满时找到的蛋会排队等位置，孵化箱里会显示排队的蛋。\n'
        + '• `||燃烧虫||`：在烈日下的 `||度假沙漠||` 第一次经过必定能找到它的蛋。\n'
        + '• 修正了「同时在玩的人数」计数器，让它更准确。\n'
        + '• 侧边菜单：上一版加的章节卡片 ⟳ 按钮已移除（它导致了一个漏洞）。要重开章节请走「进度」。\n'
    },
    {
      key: 'v0.5.19 ·',
      title: '✨ v0.5.19 · 新内容',
      md: '\n这一版让闪光交换的 24 小时冷却看得见、把地下通道挖到 500 层、重绘了宝石，还给几只传说宝可梦补回招式，并修掉包括 iPhone 白屏在内的一批问题。\n\n'
        + '## 🔁 交换\n'
        + '• 收到或得到的闪光，24 小时冷却现在会显示出来。在交换网格里，一个要等冷却结束才能换的种类会变黄，写「1 个在 … 后可换」并给出你最早就绪的那只闪光还差多久，而不再用绿色的「1 个可换」。\n'
        + '• 某个种类的报价里，需要等你宝可梦的那些会排在能立刻接受的后面：它们用黄框标出，你的那一格被蒙住，倒计时精确到秒跑在上面。点一下会告诉你原因，而不是直接发起交换。\n'
        + '• 不到 24 小时前进来的闪光，详情页会显示黄色标签「… 后可交换」，冷却结束就消失。\n\n'
        + '## ⛏️ 地下通道\n'
        + '• 底层从 300 层延长到 **500 层**，500 层会提示「已抵达地下通道最深处！」。\n'
        + '• 200 层之前，对手每层仍然 +0.7% 属性。200 层之后每层只 +0.2%：强队能越过 300 层，其他队伍感受不到变化。\n'
        + '• 18 种属性宝石重绘成玻璃弹珠：本色双色旋涡加一道白色反光。恶系改深紫、格斗改砖红，方便和幽灵、火系区分。\n'
        + '• 宝石稀有度改看边角的辉光（和宝可梦图鉴一样），不再用描边。背包、宝石窗口、计数器、四天王横条都是如此。\n'
        + '• 背包里宝石在每种稀有度内按属性排序（用的是游戏的属性顺序），不再按数量排。\n\n'
        + '## 🧭 体验优化\n'
        + '• 侧边菜单（电脑 / 平板）：章节卡片上多了一个小 ⟳ 按钮，直接重开当前章节，不用绕去「进度」。规则和「重新开始」一致：活动中、传说区域、爬塔或四天王联赛途中不能用，联赛会从第一个房间重新开始。\n'
        + '• 收藏：不再自动跳到 PC 最前面，保留你自己选的排序；「其他」里的「收藏」筛选依然能找到它们。收藏仍不能交换或放归，在编队选择里仍然排最前。\n'
        + '• 培育屋：不会起作用的树果不再被吃掉（孵化箱满了、或者没有百变怪时），按钮变灰并写明原因。\n'
        + '• 培育屋：宝可梦离桌途中点的树果不再被拒，立刻生效。上桌时间 0.8s → 0.45s，高兴持续 0.8s → 0.5s，返回 0.9s → 0.5s。\n'
        + '• 传说区域：分步条件会逐个计算每只宝可梦和每个道具。`||时空裂缝||` 和 `||空间裂缝||` 会显示 3/4（三只宝可梦再加宝珠），而不是 1/2，进度条同步。\n'
        + '• 传说宝可梦的辉光（图鉴、PC、交换）由黄转橙转红，范围也做到和稀有宝可梦一样大。\n'
        + '• `||合众||` 地区：每个道路、城镇、洞窟的训练家都换成了原作里会出现的那批，每个道馆馆主都有自己的馆内训练家。新增训练家职业：飞行员。\n'
        + '• 新增隐私政策，可从标题页和「选项 › 账号」进入。\n\n'
        + '## ⚔️ 补回的招式\n'
        + '• `||谢米||` 与 `||天空形态||` 学会 `||种子闪光||`（Lv.86 / 92）。\n'
        + '• `||酋雷姆||`、`||暗黑酋雷姆||`、`||焰白酋雷姆||` 学会 `||冰封世界||`。\n'
        + '• `||龙卷云||`、`||雷电云||`、`||土地云||`（含灵兽形态）学会 `||凛冽风暴||`、`||雷电风暴||`、`||热沙风暴||`。\n'
        + '• `||美洛耶塔||`（两种形态）学会 `||古老之歌||`。\n'
        + '• `||由克希||`、`||艾姆利多||`、`||亚克诺姆||` 在 Lv.35 左右学会 `||神秘之力||`。\n'
        + '• `||雷吉斯奇鲁||` 在 Lv.29 学会 `||铁头||`。\n\n'
        + '## 🐛 修复\n'
        + '• iPhone：战斗占用内存更少。捕获与重复特效、转场遮罩、像素图层用完立刻释放内存而不是累积，应当能避免白屏后自动重载。\n'
        + '• 欢迎回来：天气和昼夜跟着离线经过的小时数走，不再整段离线都停在回来那一刻。\n'
        + '• 欢迎回来：循环章节跨到独立地区时 ₽ 收益算对了（以前可能显示成负数）。\n'
        + '• 地下通道：去过地质碎片或商店后，探险不会再卡在第 1 层。\n'
        + '• 交换：报价的昵称和挂出时长不再重叠。\n'
        + '• 关掉捕获动画时，捕获率依然会跟着投球结果一起显示。\n'
    },
    {
      key: 'v0.5.1831 ·',
      title: '🐛 v0.5.1831 · 修复',
      md: '\n这一版修了「欢迎回来」界面的一个显示问题。\n\n'
        + '## 🐛 修复\n'
        + '• 欢迎回来：离线期间捕获的团体战 Boss，不会再在「闪光捕获」里重复出现一次。\n'
    },
    {
      key: 'v0.5.183 ·',
      title: '🧭 v0.5.183 · 体验优化',
      md: '\n这一版今晚就开放 15000 名训练家活动的最后一个地区，同时加速培育屋，并让服务器繁忙时游戏更稳。\n\n'
        + '## 🎉 15000 名训练家活动\n'
        + '• 活动的最后一个地区今晚就开放（原定明天下午）。游戏更新后即可看到。\n\n'
        + '## 🧭 体验优化\n'
        + '• 培育屋：你的宝可梦获得家族经验的速度翻倍。\n'
        + '• 欢迎回来：离线期间捕获的团体战 Boss、传说宝可梦、闪光，各自单独显示一条横幅。\n'
        + '• 最新地区的两种稀有道具更容易遇到。\n'
        + '• 服务器压力大时，游戏会稍等一下再刷新交换和好友，让存档顺利写入。\n'
        + '• 交换：点到收不了的闪光报价时会告诉你原因。\n'
    },
    {
      key: 'v0.5.182 ·',
      title: '🧭 v0.5.182 · 体验优化',
      md: '\n这一版让交换更顺畅、动画更省力、地下通道深层探险更快，并修了一批 bug。\n\n'
        + '## 🔄 交换\n'
        + '• 一条报价刚被人拿走时，该种类的列表会自动刷新。\n'
        + '• 每条报价会显示已挂出多久。\n'
        + '• 好友的报价一分钟内就会显示，即使你已经有这个种类。\n'
        + '• 在另一台设备上完成的交换，不会因为你在别处继续游戏而被取消。\n'
        + '• 发布失败的报价会把宝可梦还给你，而不是一直挂着。\n\n'
        + '## 📱 性能\n'
        + '• 相框列表流畅了很多。\n'
        + '• 场景切换、宝可梦中心、交换与礼物场景对设备的压力明显降低。\n\n'
        + '## ⚖️ 平衡\n'
        + '• 地下通道：出发层数越深，岩石被打碎得越快。150 层起 10 秒（原 45 秒）；100 层起 25 秒；75 层起 30 秒；50 层起 35 秒；25 层起 40 秒。\n'
        + '• 培育屋：所有宝可梦获得家族经验的速度一致，不再看稀有度。\n'
        + '• 战斗：自动换人现在会考虑等级、阶位和属性数值，不再只看属性克制。\n'
        + '• 弹珠机：进度条上的闪光宝可梦全部拿到后，它会停下而不是重新开始；新的一批会优先出现。\n\n'
        + '## 🧭 体验优化\n'
        + '• 图鉴：「筛选」里新增按稀有度筛选。\n\n'
        + '## 🐛 修复\n'
        + '• 存档：新开的一局不会再误覆盖你的在线存档。\n'
        + '• 商店：卖掉一个道具后，列表里其他道具不会再跳动。\n'
        + '• 宝可方块 Boss：从团体战首页也能正常显示，加载时不再报错。\n'
        + '• 图鉴：改过设备时间后，NEW 标记不会再一直卡着。\n'
        + '• 回归时显示的结果摘要，在小屏＋大字号下不再被截断。\n'
    },
    {
      key: 'v0.5.181 ·',
      title: '🐛 v0.5.181 · 修复',
      md: '\n这一版让手机端更省力、挂在屏幕上时更省电，把「联盟之后」的一章缩短了一半，并修了一批 bug。\n\n'
        + '## 📱 性能\n'
        + '• 培育屋、队伍/电脑在 iPhone / iPad 上打开不再卡死，电脑里宝可梦很多也一样。\n'
        + '• 停在图鉴、进度这类页面上时，耗电更少。\n'
        + '• 电脑上你切去玩别的东西时，游戏画面会暂停，但对战照常继续。\n\n'
        + '## ⚖️ 平衡\n'
        + '• 「联盟之后」有一章长度减半。\n'
        + '• 「联盟之后」的一种稀有道具出现得更频繁。\n'
        + '• 星桃果出现得稍微少一些，战斗塔售价 325 战斗点。\n\n'
        + '## 🐛 修复\n'
        + '• 如果登录把你的本机存档换成了在线存档，14 天内可以在「选项」里把它找回来。\n'
        + '• 联盟处，重复宝可梦也会按「+1 基础形态」选项合并。\n'
        + '• 小果然、果然翁、图图犬现在有真正的招式了。\n'
        + '• 15000 训练家团体战：raid 途中可以换盟友，下一场战斗生效。\n'
        + '• 交换：「关联地区」那一侧不再卡在加载中。\n'
        + '• 有排名的宝可梦生的蛋可以重新交换了。\n'
        + '• 精英战里传说区域的名称也翻译了。\n'
    },
    {
      key: 'v0.5.18 ·',
      title: '✨ v0.5.18 · 新内容',
      md: '\n这一版能在地下通道从更深处出发、给电脑加了筛选，并修了几个 bug —— 包括「离线期间获得的宝可梦可能丢失」。\n\n'
        + '## ⛏️ 地下通道\n'
        + '• 探险可以从第 150 层出发。\n'
        + '• 出发层数越深，已通关楼层的产出倍率越高：第 50 层起 ×1.05，第 150 层起 ×1.3。\n'
        + '• 柜台处每种宝石不再显示你已有多少：点一下就买一个。\n\n'
        + '## 🧭 体验优化\n'
        + '• 电脑：新增「可以升阶」筛选，直接列出能进入下一阶段的宝可梦。\n\n'
        + '## 🔁 交换\n'
        + '• 收到已拥有的宝可梦时，不再提升你那只的等级；城镇里的交换同样遵循这条规则。\n\n'
        + '## 🐛 修复\n'
        + '• 离线期间的收获（异色、传说、Boss、战斗塔）会立刻保存：关掉游戏也不会再丢。\n'
        + '• 队伍：替补同种宝可梦、或精英战中第二只传说，会直接顶替位置，不再挤掉其他成员。\n'
        + '• 游戏城：老虎机的「统计」页签会等卷轴停下再显示结果，自动模式同样。\n'
    },
    {
      key: 'v0.5.17 ·',
      title: '✨ v0.5.17 · 新内容',
      md: '\n这一版给游戏城加了「统计」页签、给交换加了「筛选」按钮，并采纳了几条你们的建议。\n\n'
        + '## ✨ 新内容\n'
        + '• 游戏城：收益旁边新增「统计」页签，显示自上次重置以来这台机器让你赔了多少、赚了多少。\n'
        + '• 老虎机：一条曲线把你赢到的代币和同样投入的平均水平做对比，高于平均显示绿色，低于显示红色。\n'
        + '• 弹珠机：赢到的道具会带数量显示，稀有的排在前面。\n'
        + '• 交换：已经拥有的种类会被隐藏，新的「筛选」按钮可以把它们调回来，也能按稀有度或「能成交的」筛选。\n'
        + '• 宝可方块 Boss：V 段之后继续升到 X 段，每段再多 2 个宝可方块。\n\n'
        + '## 🧭 体验优化\n'
        + '• 闪光团体战：大师球进度条改到团体战卡片里显示，取代原来的步骤条。\n'
        + '• 培育屋：在手机上，每只寄养的宝可梦会在它的格子上显示等级。\n'
        + '• 商店 › 出售：糖果按大小排序，和背包里一致。\n'
        + '• 传说区域：在传说宝可梦之前没有路径的地方，不再显示「只有传说宝可梦能被捕获」这句话。\n\n'
        + '## 🐛 修复\n'
        + '• 被禁用的招式，在糖果工厂和战斗塔里同样禁用。\n'
        + '• 「找到两个存档」：离线补算会等你先做选择。\n'
        + '• 两台设备同时开着同一局时，不再反复让你在两个存档之间二选一。\n'
        + '• 团体战：页面重新加载时，队友派出的宝可梦不再从中途的团体战里消失。\n'
        + '• 活动横幅上的「?」气泡改为显示在进度条与按钮之上。\n'
    },
    {
      key: 'v0.5.161 ·',
      title: '🐛 v0.5.161 · 修复',
      md: '\n针对「15000 名训练家」活动的修复，外加两处交换改进。\n\n'
        + '## 🐛 修复\n'
        + '• 「15000 名训练家」活动：你的队伍和盟友会显示在横幅里，随时点它们就能更换。\n\n'
        + '## 🧭 体验优化\n'
        + '• 交换：「你给出」和「你收到」的搜索现在能搜到该种类的整个进化家族。\n'
        + '• 交换：重新加载页面后，「你给出」的列表仍会保留。\n'
    },
    {
      key: 'v0.5.16 ·',
      title: '✨ v0.5.16 · 新内容',
      md: '\n冲 15000！Poke\'Catch 快有 15000 名训练家了：为此，一场为期一周的活动从今天 16:00（巴黎时间）开始。\n\n'
        + '## 🎉 15000 名训练家\n'
        + '• 团体战顶部会出现一条新横幅，持续一周。\n'
        + '• 在每一个你已经打赢联盟的地区，可以从三只里挑一只闪光初始宝可梦，然后在团体战里捕获它。\n'
        + '• 每颗球 1%，最迟第 150 颗必出大师球，和闪光团体战一样。\n'
        + '• 捕获后才会开启下一个地区。每天在活动开始的同一时间点，会再开放一个地区。\n'
        + '• 这些初始宝可梦可以交换，和「10000」那批蛋一样。需要登录才能参与。\n\n'
        + '## 🧭 体验优化\n'
        + '• 培育屋最多可提前存放 4 颗桃椰果：每颗让一枚蛋的概率翻倍。\n\n'
        + '## 🐛 修复\n'
        + '• 从你的另一个账号发布的过期交换，不再阻塞新的报价。\n'
    },
    {
      key: 'v0.5.151 ·',
      title: '🐛 v0.5.151 · 修复',
      md: '\n换到新地址之后，有一部分玩家出现了存档问题。这一版应当能把它们修好。\n\n'
        + '## 🌐 新地址\n'
        + '• 之前在旧地址登录过、现在 Google 或 Discord 拒绝你登录？在同一个浏览器里打开 https://pokecatch-online.app ：游戏会自动把你重新连回账号。\n'
        + '• 在旧地址没登录玩的那一局也会回来：在你当初玩的那个浏览器里打开新地址。\n'
        + '• 登录时，本机全新的那一局会让位给你的在线存档，不再多问。\n'
        + '• 现在的「退出登录」只退出当前这台设备。\n\n'
        + '## 📱 手机\n'
        + '• 安卓上，游戏可以重新从 Chrome 安装成应用了。\n\n'
        + '存档还是没回来？把你的训练家名（名字#1234）发到 #bugs。\n'
    },
    {
      key: 'v0.5.15 ·',
      title: '✨ v0.5.15 · 新内容',
      md: '\n闪光团体战换了新日历：每天所有地区都有一个对等的 Boss，星期几决定当天的稀有度。\n\n'
        + '## 🗓️ 每个地区都有对等的 Boss\n'
        + '• 每天，所有地区的闪光 Boss 都相互呼应：稀有度相同、进化阶段相同，还有一个共同点——多数情况下是属性。\n'
        + '• 不管你当天抽到哪个地区，你的 Boss 和别人的 Boss 是等价的。\n'
        + '• 稀有宝可梦重回闪光团体战。\n\n'
        + '## 📅 一周的节奏\n'
        + '• 周一、周二、周四：普通 Boss。\n'
        + '• 周三、周五：少见 Boss。\n'
        + '• 周六：稀有 Boss。\n'
        + '• 周日：稀有 Boss，且是各地区最抢手的那一类。\n\n'
        + '## ⚖️ 稀有度\n'
        + '• 一些原本极难遇到的宝可梦被调整为「稀有」，它们的交换手续费与培育屋费用也随之变化。\n'
    }
  ];
  function localizeChangelog(T) {
    var arr = T && T.CHANGELOG;
    if (!arr || !arr.length) return 0;
    var n = 0;
    for (var i = 0; i < arr.length; i++) {
      var e = arr[i];
      if (!e || typeof e.title !== 'string') continue;
      for (var j = 0; j < CL_ZH.length; j++) {
        var z = CL_ZH[j];
        if (e.title.indexOf(z.key) < 0) continue;
        if (e['zh-Hans'] && e['zh-Hans'].md) continue;   /* 上游哪天自带中文就别覆盖 */
        e['zh-Hans'] = { title: z.title, md: z.md };
        n++;
      }
    }
    return n;
  }
  window.__pcChangelogZh = function () { try { return localizeChangelog(window.__pcT); } catch (e) { return 0; } };
  (function clLoop() {
    var tries = 0;
    var t = setInterval(function () {
      tries++;
      var done = 0;
      try { done = localizeChangelog(window.__pcT); } catch (e) { }
      if (done > 0 || tries > 120) clearInterval(t);
    }, 500);
  })();
  window.__pcUI = { toast: toast, el: el, openUrl: openUrl, whenReady: whenReady, banner: banner, hud: hud,
    saveKey: saveKey, rawSave: rawSave, putSave: putSave, looksLikeSave: looksLikeSave, ballIcon: ballIcon,
    modal: modal };
})();
