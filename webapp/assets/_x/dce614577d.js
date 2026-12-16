/*
 * pc-offline.js —— 解除离线限制
 *   1. 资源全部本地（boot.js 已把 CDN 指回本地 origin，这里只兜底）
 *   2. 断网即用：fetch / XHR / sendBeacon 对非本地地址立即失败，不再 3×15s 重试挂死
 *   3. 云存档 / 登录 / 排行等联网功能静默降级（supabase vendor 不打包 → window.supabase 为 undefined）
 *   4. 默认中文（首次启动写 pokecatch.lang），navigator.onLine 恒 true
 */
(function () {
  if (window.__pcOffline) return;

  var state = { blocked: 0, errors: [] };
  window.__pcOffline = state;
  window.PC_OFFLINE = 1;

  /* ★ 上游反篡改/时间炸弹的数据层兜底（第三道保险）
     tools/patch-shim.cjs 已把 ut() 源码级短路；这里保证即使上游改名让 patch 失效，
     localStorage["pokecatch-perf-m"] 的触发时刻也永远在 400 天后（> ut() 的 24h 调度窗口），
     ut() 计算 rn=Pa-now 后既不会立刻触发、也不会排定时器。
     b 必须等于当前 BUILD，否则 ut() 会把 s 重置成 now 给 1~2 小时宽限后又触发。 */
  try {
    var far = Date.now() + 400 * 24 * 3600 * 1000;
    localStorage.setItem('pokecatch-perf-m', JSON.stringify({
      f: far, s: far, b: String(window.BUILD || ''), p: 0
    }));
  } catch (e) { }

  function isLocal(url) {
    if (!url) return true;
    var s = String(url);
    if (/^(data|blob|about|javascript|mailto|tel|chrome-extension):/i.test(s)) return true;
    try {
      var u = new URL(s, location.href);
      return u.origin === location.origin;
    } catch (e) {
      return true;
    }
  }

  function note(url) {
    state.blocked++;
    if (state.errors.length < 20) state.errors.push(String(url).slice(0, 120));
  }

  /* ---- fetch ---- */
  var origFetch = window.fetch;
  if (typeof origFetch === 'function') {
    window.fetch = function (input, init) {
      var url = typeof input === 'string' ? input : (input && input.url) || '';
      if (!isLocal(url)) {
        note(url);
        return Promise.reject(new TypeError('pc-offline: blocked ' + url));
      }
      return origFetch.apply(this, arguments);
    };
  }

  /* ---- XMLHttpRequest ---- */
  var XO = XMLHttpRequest.prototype.open;
  var XS = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function (method, url) {
    this.__pcUrl = url;
    return XO.apply(this, arguments);
  };
  XMLHttpRequest.prototype.send = function () {
    if (!isLocal(this.__pcUrl)) {
      note(this.__pcUrl);
      var self = this;
      setTimeout(function () {
        try {
          self.dispatchEvent(new ProgressEvent('error'));
          self.dispatchEvent(new ProgressEvent('loadend'));
        } catch (e) { }
      }, 0);
      return;
    }
    return XS.apply(this, arguments);
  };

  /* ---- navigator.sendBeacon ---- */
  if (navigator.sendBeacon) {
    var ob = navigator.sendBeacon.bind(navigator);
    navigator.sendBeacon = function (url, data) {
      if (!isLocal(url)) { note(url); return false; }
      return ob(url, data);
    };
  }

  /* ---- 在线状态：WebView 里偶发误报离线，恒 true 避免整屏报错 ---- */
  try {
    Object.defineProperty(navigator, 'onLine', { get: function () { return true; }, configurable: true });
  } catch (e) { }

  /* ---- 默认中文 ---- */
  try {
    if (!localStorage.getItem('pokecatch.lang')) localStorage.setItem('pokecatch.lang', 'zh-Hans');
  } catch (e) { }

  /* ---- 上线比例：0 = 不参加任何联网灰度（云存档/排行直接降级） ---- */
  window.ONLINE = 0;

  /* ---- 不要清 window.supabase！----
     以前这里 `window.supabase = undefined`，导致 Cloud 模块的 init 直接短路：
     内部 client（`U`）永远是 null → 交换页渲染时调 `Cloud.trades.species()` 里
     的 `U.rpc(...)` 抛 TypeError → 整个「交换」页面崩掉，连纯本地的
     「居民请求（NPC 交换）」面板也一起渲染不出来。
     现在保留 vendor（boot.js 的 vendor 列表已恢复）：client 正常创建，
     所有 rpc 只会返回错误对象（离线时网络被拦），页面能正常渲染，
     NPC 交换完全走本地、不受影响。 */

  /* ---- 离线时 Cloud 的提示语统一静音（只过滤联网相关文案，不动游戏本体 toast） ---- */
  window.addEventListener('DOMContentLoaded', function () {
    var tries = 0;
    var timer = setInterval(function () {
      tries++;
      var T = window.__pcT;
      var ui = T && T.UI;
      if (ui && typeof ui.toast === 'function') {
        clearInterval(timer);
        var orig = ui.toast;
        try {
          Object.defineProperty(ui, 'toast', {
            configurable: true,
            value: function (text) {
              var s = String(text || '');
              if (/sauvegarde en ligne|cloud save|hors ligne|offline|connect|connexion|network|r[ée]seau/i.test(s)) return;
              return orig.apply(ui, arguments);
            }
          });
        } catch (e) { /* 属性被上游锁定时忽略，不影响主流程 */ }
      } else if (tries > 600) {
        clearInterval(timer);
      }
    }, 150);
  });

  /* ---------------- 云交换 API 的离线兜底 ----------------
     离线包 window.ONLINE=0 → Cloud 不创建 client（内部 U=null）→ Cloud.trades 的每个方法里
     `U.rpc(...)` 会**同步抛 TypeError**，把整个「交换」页的渲染打断 —— 连纯本地的
     「居民请求（NPC 交换）」面板都出不来（实测：Cannot read properties of null (reading 'rpc')）。
     这里把所有 trades 方法包一层：抛错或失败一律返回空结果，页面照常渲染，
     NPC 交换（Adventure.npcTrade/npcOffers，完全本地）就不再受影响。 */
  function wrapTrades(T) {
    try {
      var C = T && T.Cloud, tr = C && C.trades;
      if (!tr) return false;
      if (tr.__pcWrapped) return true;
      var EMPTY = function () { return { data: [], error: null, status: 503 }; };
      Object.keys(tr).forEach(function (k) {
        var f = tr[k];
        if (typeof f !== 'function' || f.__pcWrapped) return;
        var w = function () {
          try {
            var r = f.apply(tr, arguments);
            if (r && typeof r.then === 'function') return r.then(null, EMPTY);
            return r;
          } catch (e) { return Promise.resolve(EMPTY()); }
        };
        w.__pcWrapped = true;
        try { tr[k] = w; } catch (e) { }
      });
      tr.__pcWrapped = true;
      return true;
    } catch (e) { return false; }
  }
  var wtTries = 0;
  var wtTimer = setInterval(function () {
    wtTries++;
    if (wrapTrades(window.__pcT) || wtTries > 400) clearInterval(wtTimer);
  }, 150);

  /* ---------------- 「15000 名训练家」活动：本地 pick ----------------
     Fete15.pick() 会 await Cloud.fete15.pick(reg, id, uid) 拿服务器分配的 uid
     （这个 uid 之后会跟着 raid 敌人走，捕获时写回 S.fete15.got）。离线没有 client，
     这里给一个纯本地实现：原样回 id + uid，其余逻辑（pity/tries/got）本来就是本地的。 */
  function stubFete15(T) {
    try {
      var C = T && T.Cloud;
      if (!C) return false;
      var f = C.fete15;
      if (f && f.__pcLocal) return true;
      if (!f) { try { f = C.fete15 = {}; } catch (e) { return false; } }
      f.pick = function (reg, id, uid) {
        var u = (typeof uid === 'string' && uid) ? uid
          : ('f15' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6));
        return Promise.resolve({ data: { id: id, uid: u, again: false } });
      };
      f.__pcLocal = true;
      return true;
    } catch (e) { return false; }
  }
  var ftTries = 0;
  var ftTimer = setInterval(function () {
    ftTries++;
    if (stubFete15(window.__pcT) || ftTries > 400) clearInterval(ftTimer);
  }, 150);
  /* 兜底：万一上游在 Cloud 初始化时把 fete15 又盖掉，慢速补回来 */
  setInterval(function () {
    try {
      var C = window.__pcT && window.__pcT.Cloud;
      if (C && (!C.fete15 || !C.fete15.__pcLocal)) stubFete15(window.__pcT);
    } catch (e) { }
  }, 2000);

  /* ---------------- 圣诞礼物（0.5.22 新增）：本地领取 ----------------
     上游 `Noel.claim()`（源码 `je()`）必须两件事：`a.Cloud?.user`（登录）+ `a.Cloud.noel.claim()`
     （**服务器**发奖，连闪光蛋的 uid 都由服务器给）。
     离线包：pc-cheat 的 `fakeCloud()` 塞了假 user → 「Cadeaux de Noël」横幅会正常出现；
     但 `Cloud.noel` 不存在 → 点礼物 `Me = await a.Cloud.noel.claim(...)` 抛 TypeError，
     玩家看到的就是「点了没反应」。
     这里补一个纯本地实现，返回与服务器**同构**的 `{data:{day,box,got}}`，交给上游自己的
     `P(box)` / `makeMon+receive` 落地：
       · 物品 / 金币 / 宝可元 / 宝可方块按日程发；
       · 12/6、12/12、12/18 是「冬季闪光蛋」：从**已到达地区**的冰系里挑一只，
         优先你还没有闪光的家族；id + uid 交上游 `makeMon(id, EGG_LEVEL, {shiny:true})`。
       · 已领天数写进 `S.noel.got`（与上游共用，重载/换页不会重复领）。 */
  function parisDayIdx(t) {
    try {
      var p = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit'
      }).format(t || Date.now()).split('-');
      var y = +p[0], mo = +p[1], d = +p[2];
      if (y > 2026) return 32;
      return mo === 12 ? d : 0;
    } catch (e) { return 0; }
  }
  function icePick(T, regions, shinyFams) {
    try {
      var ST = T.STORY || {}, PD = T.POKEDEX || [], G = T.Game;
      /* 上游 REGIONS[i].dex 是**区间** [1,151]，不是 id 列表 —— 按元素取会一个都选不出来。 */
      var allowed = null;
      if (regions && regions.length && ST.REGIONS) {
        allowed = {};
        for (var i = 0; i < ST.REGIONS.length; i++) {
          var r = ST.REGIONS[i];
          if (!r || regions.indexOf(r.key) < 0) continue;
          var dx = r.dex;
          if (!dx) continue;
          if (dx.length === 2 && typeof dx[0] === 'number' && typeof dx[1] === 'number') {
            for (var id2 = dx[0]; id2 <= dx[1]; id2++) allowed[id2] = 1;
          } else {
            for (var k = 0; k < dx.length; k++) allowed[dx[k]] = 1;
          }
        }
      }
      var haveShiny = {};
      (shinyFams || []).forEach(function (f) { haveShiny[f] = 1; });
      var bIn = [], aIn = [], bAll = [], aAll = [];
      for (var j = 0; j < PD.length; j++) {
        var p = PD[j];
        if (!p || p.id == null) continue;
        if (!p.types || p.types.indexOf('ice') < 0) continue;
        if (p.legendary || p.mythical) continue;
        var fam = p.id;
        try { fam = G.candyFamily(p.id) || p.id; } catch (e) { fam = p.id; }
        var fresh = !haveShiny[fam];
        if (allowed && !allowed[p.id]) { (fresh ? bAll : aAll).push(p.id); }
        else { (fresh ? bIn : aIn).push(p.id); }
      }
      /* 优先级：已到达且没闪光 → 已到达 → 任意地区没闪光 → 任意地区 */
      var pool = bIn.length ? bIn : (aIn.length ? aIn : (bAll.length ? bAll : aAll));
      if (!pool.length) return null;
      return pool[Math.floor(Math.random() * pool.length)];
    } catch (e) { return null; }
  }
  function noelBox(T, day, regions, shinyFams) {
    if (day === 6 || day === 12 || day === 18) {
      var id = icePick(T, regions, shinyFams);
      if (id != null) {
        return { k: 'mon', id: id, uid: 'pcn' + day + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5) };
      }
    }
    if (day === 25) return { k: 'money', n: 500000 };
    var cyc = [
      { k: 'item', item: 'rare-candy', n: 20 },
      { k: 'coin', n: 5000 },
      { k: 'money', n: 250000 },
      { k: 'bloc', n: 20 }
    ];
    return cyc[day % cyc.length];
  }
  function stubNoel(T) {
    try {
      var C = T && T.Cloud;
      if (!C) return false;
      /* 0.6.24+：Noel.claim 先看 DayFile.fresh()；离线包没有 dayfile 文件，
         会在调用 Cloud.noel.claim 之前直接返回 {error:"no_file"}，UI 显示「暂时无法连接」。
         这里只把 Noel 用到的 fresh() 固定为 true（其它 DayFile 功能不受影响），
         让后面的本地 Cloud.noel.claim 真正执行。 */
      try {
        if (T.DayFile && typeof T.DayFile.fresh === 'function' && !T.DayFile.__pcFresh) {
          T.DayFile.fresh = function () { return true; };
          T.DayFile.__pcFresh = true;
        }
      } catch (e) { }
      var n = C.noel;
      if (n && n.__pcLocal) return true;
      if (!n) { try { n = C.noel = {}; } catch (e) { return false; } }
      n.claim = function (regions, shinyFams, uid) {
        try {
          var cfg = (T.CONFIG && T.CONFIG.NOEL) || {};
          var now = Date.now();
          if (!cfg.ON || now < Date.parse(cfg.FROM) || now >= Date.parse(cfg.TO)) {
            return Promise.resolve({ error: 'closed' });
          }
          var S = T.Game && T.Game.S;
          if (!S) return Promise.resolve({ data: { error: 'server' } });
          var noel = S.noel || (S.noel = { got: {} });
          noel.got = noel.got || {};
          var today = parisDayIdx(now);
          var upTo = Math.min(today, cfg.UPTO || cfg.LAST);
          var day = null;
          for (var d = cfg.FIRST; d <= upTo; d++) { if (!noel.got[d]) { day = d; break; } }
          if (day == null) return Promise.resolve({ data: {} });
          var box = noelBox(T, day, regions, shinyFams);
          return Promise.resolve({ data: { day: day, box: box, got: {} } });
        } catch (e) { return Promise.resolve({ data: { error: 'server' } }); }
      };
      n.__pcLocal = true;
      return true;
    } catch (e) { return false; }
  }
  var ntTries = 0;
  var ntTimer = setInterval(function () {
    ntTries++;
    if (stubNoel(window.__pcT) || ntTries > 400) clearInterval(ntTimer);
  }, 150);
  /* 兜底：Cloud 初始化时可能整体重建，慢速补回 */
  setInterval(function () {
    try {
      var C = window.__pcT && window.__pcT.Cloud;
      if (C && (!C.noel || !C.noel.__pcLocal)) stubNoel(window.__pcT);
    } catch (e) { }
  }, 2000);

  /* ---------------- 居民交换面板（补回上游漏掉的那一块） ----------------
     0.5.15 的交换模块里定义了 _e()（「Demandes des habitants」面板），
     但整包**没有任何地方调用它** → 交换页永远看不到居民请求（上游回归）。
     这里用游戏自己的 DOM 结构与 CSS 类（.ot-npc / .ot-tile.npc / .ot-pair…）
     把面板补回 #screen-trade，确认与展示直接调官方导出的
     Screens.trade.npcAsk / npcReveal，交换本身是 Adventure.npcTrade（纯本地）。 */
  var NPC_NAMES = null;
  function npcName(T, id) {
    /* 名字在 T.POKEDEX（数组，728 条）；T.DEX 是空的，UI.monName 会抛错 */
    try {
      if (!NPC_NAMES) {
        NPC_NAMES = {};
        var PD = T.POKEDEX || [];
        for (var i = 0; i < PD.length; i++) {
          if (PD[i] && PD[i].id != null && PD[i].name) NPC_NAMES[PD[i].id] = PD[i].name;
        }
      }
      if (NPC_NAMES[id]) return NPC_NAMES[id];
    } catch (e) { }
    return '#' + id;
  }
  function npcSprite(T, id, shiny) {
    try { if (T.UI && T.UI.sprBox) return T.UI.sprBox(id, !!shiny, 1.25, 56); } catch (e) { }
    return '<img src="assets/pokemon/' + id + '.png" alt="">';
  }
  function npcTile(T, A, o) {
    var spare = null;
    try { spare = A.spareMon(o); } catch (e) { }
    var ready = !!spare;
    var give = npcName(T, o.give), get = npcName(T, o.get);
    var b = document.createElement('button');
    b.className = 'ot-tile npc ' + (ready ? 'ready' : 'off');
    b.title = ready
      ? '可交换：用电脑里 Lv.' + spare.level + ' 的 ' + give + ' 换 ' + get + '（同等级）'
      : '电脑里没有可用的 ' + give + '（要同地区、不在队伍、非闪光、非收藏）';
    b.innerHTML = '<span class="ot-who">' + (o.town || '') + '</span>'
      + '<span class="ot-time"><span class="' + (ready ? 'ot-ready' : 'ot-done') + '">'
      + (ready ? '可交换' : '缺 ' + give) + '</span></span>'
      + '<div class="ot-pair">'
      + '<div class="ot-box get any">' + npcSprite(T, o.get) + '</div>'
      + '<span class="ot-arrow">⇄</span>'
      + '<div class="ot-box give any">' + npcSprite(T, o.give) + '</div>'
      + '</div>'
      + '<div style="font:600 10px/1.3 system-ui;color:#93a3c0;margin-top:2px">'
      + give + ' → ' + get + '</div>';
    b.onclick = function (ev) {
      if (ev && ev.target && ev.target.closest && ev.target.closest('.tip-host')) return;
      if (!ready) {
        try { T.UI.toast('电脑里没有可交换的 ' + give + '（同地区、不在队伍、非闪光、非收藏）'); } catch (e) { }
        return;
      }
      var ask = T.Screens && T.Screens.trade && T.Screens.trade.npcAsk;
      Promise.resolve(ask ? ask(o) : true).then(function (ok) {
        if (!ok) return;
        var r = null;
        try { r = A.npcTrade(o); } catch (e) { }
        if (!r) { try { T.UI.toast('已经没有可交换的 ' + give + ' 了'); } catch (e) { } return; }
        var rev = T.Screens.trade.npcReveal;
        if (typeof rev === 'function') {
          try { Promise.resolve(rev(r.gave, r.got, r.isNew, o.town, r.dup, r.evolved)); } catch (e) { }
        }
        try { T.App.refresh && T.App.refresh(); } catch (e) { }
      })['catch'](function () { });
    };
    return b;
  }
  function npcPanel(T) {
    var A = T.Adventure, S = T.Game && T.Game.S;
    if (!A || !S) return null;
    var offers = [];
    try { offers = A.npcOffers() || []; } catch (e) { return null; }
    if (!offers.length) return null;
    var pend = [], doneN = 0, sig = [];
    for (var i = 0; i < offers.length; i++) {
      var o = offers[i];
      if (A.npcTradeDone(o)) { doneN++; continue; }
      pend.push(o);
      var sp = null; try { sp = A.spareMon(o); } catch (e) { }
      sig.push(o.give + '>' + o.get + ':' + (sp ? sp.level : 0));
    }
    if (!pend.length) return null;
    var folded = false;
    try { folded = localStorage.getItem('pc-npc-fold') === '1'; } catch (e) { }
    var wrap = document.createElement('div');
    wrap.className = 'ot-npc' + (folded ? ' folded' : '');
    wrap.setAttribute('data-pc-sig', sig.join('|'));
    wrap.innerHTML = '<button class="ot-npc-head" aria-expanded="' + (!folded) + '">'
      + '<span>居民的交换请求</span>'
      + '<span class="ot-npc-sum"><b>' + doneN + '</b> / ' + offers.length + ' 已完成</span>'
      + '<span class="ot-npc-chev" aria-hidden="true">▾</span></button>'
      + '<div class="pc-grid ot-board"></div>';
    wrap.querySelector('.ot-npc-head').onclick = function () {
      var f = wrap.classList.toggle('folded');
      wrap.querySelector('.ot-npc-head').setAttribute('aria-expanded', f ? 'false' : 'true');
      try { localStorage.setItem('pc-npc-fold', f ? '1' : '0'); } catch (e) { }
    };
    var board = wrap.querySelector('.ot-board');
    pend.sort(function (a, b) {
      var sa = null, sb = null;
      try { sa = A.spareMon(a); } catch (e) { }
      try { sb = A.spareMon(b); } catch (e) { }
      return (sb ? 1 : 0) - (sa ? 1 : 0);
    });
    for (var j = 0; j < pend.length; j++) board.appendChild(npcTile(T, A, pend[j]));
    return wrap;
  }
  function npcEnsure(T) {
    var scr = document.getElementById('screen-trade');
    /* 不要求 .active：有的环境下 App.show 只渲染不切类；
       只要这个屏幕已经渲染出内容（innerHTML 非空）就挂面板。 */
    if (!scr || scr.innerHTML.length < 40) return;
    var panel = null;
    try { panel = npcPanel(T); } catch (e) { return; }
    var old = scr.querySelector('.ot-npc');
    if (!panel) { if (old) old.parentNode.removeChild(old); return; }
    var sig = panel.getAttribute('data-pc-sig');
    if (old && old.getAttribute('data-pc-sig') === sig) return;   /* 内容没变就别重建 */
    if (old) old.parentNode.removeChild(old);
    scr.insertBefore(panel, scr.firstChild);
  }
  var npcTries = 0;
  var npcTimer = setInterval(function () {
    npcTries++;
    var T = window.__pcT;
    if (T && T.Adventure && T.Game && T.Game.S) {
      try { npcEnsure(T); } catch (e) { }
    }
    if (npcTries > 40000) clearInterval(npcTimer);
  }, 1500);

  /* ---------------- 培育屋 20 格（运行时把已购数拉满） ----------------
     容量 = min(CONFIG.PENSION.SLOTS, max(S.pension.open[k] ?? 1, 已用, 1))；
     CONFIG 那边已由 patch-shim 抬到 20，这里只要把 open 写到 20 就生效。
     官方的 SLOT_SHOP 只有 3 档（买不到 20），所以直接写 open，不去伪造价格表。 */
  var penTries = 0, penDone = false;
  function ensurePension20(T) {
    if (penDone) return true;
    var G = T && T.Game;
    if (!G || !G.S || typeof G.pension !== 'function') return false;
    var P = T.CONFIG && T.CONFIG.PENSION;
    if (!P || P.SLOTS < 20) return false;         /* 配置没打上就别硬写，免得白改存档 */
    var cap = P.SLOTS | 0, eggsCap = P.INCUBATOR | 0;
    var st = null;
    try { st = G.S.pension; } catch (e) { return false; }
    if (!st || typeof st !== 'object') return false;
    var open = st.open || (st.open = {});
    var need = false;
    if ((+open.slots || 0) < cap) { open.slots = cap; need = true; }
    if ((+open.eggs || 0) < eggsCap) { open.eggs = eggsCap; need = true; }
    if (need) {
      try { G.save(); } catch (e) { }
      try { T.App && T.App.refresh && T.App.refresh(); } catch (e) { }
    }
    penDone = true;
    return true;
  }
  var penTimer = setInterval(function () {
    penTries++;
    if (ensurePension20(window.__pcT) || penTries > 400) clearInterval(penTimer);
  }, 200);

  /* ---------------- 蛋资质显示（物种 / 是否闪光 / 剩余时间） ----------------
     官方没有任何「蛋潜质」界面（全文 potentiel/Aperçu 命中 0），但结果是**确定性哈希**：
       fixedRoll("egg", egg.k) < rate      // Game.fixedRoll 就是内部的 an()，已导出
       rate = (egg.sp ? max(1/16, PENSION.SHINY_RATE) : PENSION.SHINY_RATE) * (egg.bx ? 2 : 1)
     所以这里只是把「产蛋那刻就定好的结果」显示出来，不改任何结果。 */
  var EGG_NAMES = null;
  function monName(T, id) {
    try {
      if (!EGG_NAMES) {
        EGG_NAMES = {};
        var PD = T.POKEDEX || [];
        for (var i = 0; i < PD.length; i++) if (PD[i] && PD[i].id != null && PD[i].name) EGG_NAMES[PD[i].id] = PD[i].name;
      }
      if (EGG_NAMES[id]) return EGG_NAMES[id];
    } catch (e) { }
    return '#' + id;
  }
  function eggRate(T, egg) {
    var P = (T.CONFIG && T.CONFIG.PENSION) || {};
    var base = +P.SHINY_RATE || 1 / 256;
    var par = 0;
    if (egg && egg.sp) par = (+egg.sp == 2 ? +P.SHINY_PARENT_RATE : +P.SHINY_PARENT_RATE_OLD) || 0;
    var r = par ? Math.max(par, base) : base;
    if (egg && egg.bx) r *= (+P.SHINY_BERRY_MULT || 2);
    return r;
  }
  function eggWillShiny(T, egg) {
    if (!egg) return false;
    if (egg.shiny != null) return !!egg.shiny;
    if (!Number.isInteger(egg.k)) return false;
    var roll = 0;
    try { roll = T.Game.fixedRoll('egg', egg.k); } catch (e) { return false; }
    return roll < eggRate(T, egg);
  }
  function fmtLeft(ms) {
    if (ms <= 0) return '可孵化';
    var h = Math.floor(ms / 3600e3), m = Math.round((ms % 3600e3) / 60000);
    if (m >= 60) { h += 1; m = 0; }            /* 进位，避免出现「1 小时 60 分」 */
    if (!h && !m) return '不到 1 分';
    return (h ? h + ' 小时' : '') + (m ? (h ? ' ' : '') + m + ' 分' : '');
  }
  function oneIn(r) { return r >= 1 ? '必出' : '约 1/' + Math.round(1 / r); }
  function decorateEggs(T) {
    var scr = document.getElementById('screen-pension');
    if (!scr) return 0;
    var list = scr.querySelectorAll('.pen-egg[data-egg]');
    if (!list.length) return 0;
    var eggs = [];
    try { eggs = (T.Game.S.pension && T.Game.S.pension.eggs) || []; } catch (e) { }
    var now = Date.now(), shinyN = 0, n = 0;
    for (var i = 0; i < list.length; i++) {
      var el = list[i], uid = el.getAttribute('data-egg');
      var egg = null;
      for (var j = 0; j < eggs.length; j++) if (eggs[j] && eggs[j].uid === uid) { egg = eggs[j]; break; }
      if (!egg) continue;
      n++;
      var isShiny = eggWillShiny(T, egg);
      if (isShiny) shinyN++;
      var rate = eggRate(T, egg);
      var name = monName(T, egg.id);
      var left = fmtLeft((+egg.hatchAt || 0) - now);
      var tip = name + (isShiny ? ' ✨ 闪光' : ' · 普通') + '（' + oneIn(rate) + '）· ' + left;
      if (el.getAttribute('data-pc-pot') !== tip) {
        el.setAttribute('data-pc-pot', tip);
        el.title = tip;
      }
      var badge = el.querySelector('.pc-egg-shiny');
      if (isShiny && !badge) {
        try {
          if (getComputedStyle(el).position === 'static') el.style.position = 'relative';
        } catch (e) { }
        badge = document.createElement('span');
        badge.className = 'pc-egg-shiny';
        badge.textContent = '✨';
        badge.style.cssText = 'position:absolute;right:2px;top:2px;font:800 13px/1 system-ui,sans-serif;'
          + 'color:#ffcb05;text-shadow:0 0 4px #ffcb05;pointer-events:none;z-index:3';
        el.appendChild(badge);
      } else if (!isShiny && badge) {
        badge.parentNode.removeChild(badge);
      }
    }
    /* 计数行补一句「N 只闪光」，让资质一眼可见 */
    var cnt = document.getElementById('pen-egg-n');
    if (cnt && n) {
      var txt = cnt.textContent || '';
      var marked = txt.replace(/\s*·\s*\d+\s*✨\s*$/, '');
      var next = marked + (shinyN ? ' · ' + shinyN + ' ✨' : '');
      if (next !== txt) cnt.textContent = next;
    }
    return n;
  }
  /* 调试入口（探针用；也方便以后在控制台核查蛋资质） */
  window.__pcEggPot = { rate: eggRate, will: eggWillShiny, decorate: decorateEggs, left: fmtLeft };
  var eggTries = 0;
  var eggTimer = setInterval(function () {
    eggTries++;
    var T = window.__pcT;
    if (T && T.Game && T.Game.S && T.Game.fixedRoll) {
      try { decorateEggs(T); } catch (e) { }
    }
    if (eggTries > 40000) clearInterval(eggTimer);
  }, 1000);

})();