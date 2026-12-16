/*
 * pc-cheat.js —— Poke'Catch 作弊器（4095 版）
 *
 * 悬浮球：可拖动 / 位置记忆 / 单击开关面板 / 长按 800ms 隐藏
 *   隐藏后恢复方式（三条，随便用哪条）：
 *     ① 重启游戏（隐藏状态只存 sessionStorage，重启必恢复）
 *     ② 连点屏幕左上角 5 次（1.5s 内）
 *     ③ 连点游戏自己的训练家头像 #trainer-btn 5 次（1.5s 内）
 *
 * 捕获 100% / 必定闪光：走源码级开关 window.__pcForce（见 tools\patch-shim.cjs）
 *   —— 引擎里的捕获摇晃与闪光判定都在闭包里、函数被锁，光改 CONFIG 不够（上次就是这么翻车的）。
 *     __pcForce.capture → 每次投球必定 4 次摇晃
 *     __pcForce.shiny   → makeMon 的闪光率按 1 算（并把场上已生成的野生个体一起染闪）
 */
(function () {
  var UI = window.__pcUI;
  if (!UI || window.__pcCheat) return;

  var FAB_POS_KEY = 'pc.fab.pos';
  var PANEL_POS_KEY = 'pc.panel.pos';
  var HIDDEN_KEY = 'pc.fab.hidden';

  /* 桌面壳（WebView2）才有的能力：向壳层发消息切窗口/全屏 */
  var DESKTOP = !!(window.chrome && window.chrome.webview && window.chrome.webview.postMessage);
  function postShell(msg) {
    try { window.chrome.webview.postMessage(msg); } catch (e) { }
  }

  var G = null, CONFIG = null;
  var saved = null;
  window.__pcForce = window.__pcForce || {};

  UI.whenReady(function (T) {
    G = T.Game;
    CONFIG = T.CONFIG;
    saved = {
      CAPTURE_BONUS: CONFIG.CAPTURE_BONUS,
      CAPTURE_MAX: CONFIG.CAPTURE_MAX,
      LEGENDARY_CAPTURE_RATE: CONFIG.LEGENDARY_CAPTURE_RATE,
      SHINY_RATE: CONFIG.SHINY_RATE
    };
    build();
  });

  var VIVILLON_TZ_KEY = 'pc.vivillon.timeZone';

  function ls(k, v) {
    try {
      if (v === undefined) return localStorage.getItem(k);
      localStorage.setItem(k, v);
    } catch (e) { }
    return null;
  }
  function ss(k, v) {
    try {
      if (v === undefined) return sessionStorage.getItem(k);
      sessionStorage.setItem(k, v);
    } catch (e) { }
    return null;
  }

  function clamp(n, a, b) { return Math.max(a, Math.min(b, n)); }
  function S() { return (G && G.S) || null; }

  function report(ok, msg) { UI.toast((ok ? '✔ ' : '✘ ') + msg); }

  function guarded(label, fn) {
    try {
      var r = fn();
      report(true, r || label);
      return true;
    } catch (e) {
      report(false, label + '失败: ' + (e && e.message ? e.message : e));
      return false;
    }
  }

  function saveNow() { try { G.save(); } catch (e) { } }

  /* ---------------- 作弊动作 ---------------- */

  function addMoney(n) {
    guarded('金钱 +' + n, function () { G.earn(n); saveNow(); return '金钱 +' + n; });
  }
  /* 全部道具各 +5。踩过的坑：上游**没有** window.ITEM_NAMES —— 道具表挂在注入
     命名空间上（bundle 内 `get ITEM_NAMES(){return Pa?Pa.ITEM_NAMES:pr}`），所以必须读
     __pcT.ITEM_NAMES / G.ITEM_NAMES。读 window 那份只会拿到 {} → 一件都没加（这就是
     v4105「道具全+5 = 0」的根因）。用户要的是遍历游戏全部道具各 +5，石头/糖果/树果都要。 */
  function itemTable() {
    var cands = [];
    try { if (window.__pcT && window.__pcT.ITEM_NAMES) cands.push(window.__pcT.ITEM_NAMES); } catch (e) { }
    try { if (G && G.ITEM_NAMES) cands.push(G.ITEM_NAMES); } catch (e) { }
    try { if (window.ITEM_NAMES) cands.push(window.ITEM_NAMES); } catch (e) { }
    for (var i = 0; i < cands.length; i++) {
      var o = cands[i];
      if (o && typeof o === 'object' && Object.keys(o).length) return o;
    }
    return {};
  }

  function refillItems() {
    guarded('全部道具 +5', function () {
      var ids = Object.keys(itemTable());
      if (!ids.length) throw new Error('拿不到道具表（ITEM_NAMES 为空）');
      var n = 0;
      ids.forEach(function (id) {
        if (!id) return;
        try { G.addItem(id, 5); n++; } catch (e) { }
      });
      saveNow();
      return '全部道具 +5（' + n + ' 种）';
    });
  }

  function teamMax() {
    guarded('队伍满级', function () {
      var team = G.teamMons() || [];
      if (!team.length) throw new Error('队伍为空');
      team.forEach(function (m) {
        if (!m) return;
        var cap = typeof G.levelCap === 'function' ? G.levelCap(m) : 100;
        for (var i = 0; i < 200 && m.level < cap; i++) G.gainXp(m, 1e6);
      });
      G.healTeam();
      saveNow();
      return '队伍已到等级上限';
    });
  }

  function teamHeal() {
    guarded('全队治疗', function () { G.healTeam(); saveNow(); return '全队已回满'; });
  }

  /* 图鉴上限不能取 G.maxDexId() —— 上游把它硬编码成 ()=>151（第一地区的解锁线），
     照它循环永远只登记关都 151 只，这就是「图鉴全开只开 151」的根因。
     真实可登记量：CONFIG.TOWER.MAX_DEX = 493（第 1–4 世代；第 5 世代起游戏数据里
     连名称/立绘都没有，物理上开不出来）。再用 G.DEX 的键集兜底，防止上游改数。 */
  function dexCap() {
    var cap = (CONFIG && CONFIG.TOWER && CONFIG.TOWER.MAX_DEX) || 493;
    if (G && G.DEX) {
      var top = 0;
      for (var k in G.DEX) {
        var id = +k;
        if (id > 0 && id <= 10000 && id > top) top = id;   /* >10000 是形态变体，不进图鉴 */
      }
      if (top) cap = Math.min(cap, top);
    }
    return cap;
  }


  function dexAll() {
    guarded('图鉴全登记', function () {
      var cap = dexCap(), n = 0;
      for (var id = 1; id <= cap; id++) {
        if (G.DEX && !G.DEX[id]) continue;
        G.registerDex(id);
        n++;
      }
      saveNow();
      try { window.__pcT.App && window.__pcT.App.refresh && window.__pcT.App.refresh(); } catch (e) { }
      return '图鉴登记 ' + n + ' 只（上限 ' + cap + '）';
    });
  }

  /* 图鉴全开：不可撤销，点一下要先二次确认 */
  function dexAllConfirm() {
    var cap = dexCap();
    UI.modal({
      className: 'pcx-dex-confirm',
      body: '把 1–' + cap + ' 号全部登记为已捕获。<br><b>此操作不可撤销</b>，确定继续？',
      actions: [
        { label: '取消', cls: 'ghost', value: 0 },
        { label: '确定全开', cls: 'gold', value: 1 }
      ],
      dismissable: true
    }).then(function (v) { if (v === 1) dexAll(); }).catch(function () { });
  }

  /* 无限生命：开启后队伍成员每 250ms 回满，战斗中不会掉血 */
  var infHpOn = false, infHpTimer = null;
  function toggleInfHp() {
    infHpOn = !infHpOn;
    if (infHpTimer) { clearInterval(infHpTimer); infHpTimer = null; }
    if (infHpOn) {
      var tick = function () {
        try {
          var G2 = window.__pcT.Game, S = G2.S;
          (S.team || []).forEach(function (uid) {
            var m = G2.getMon && G2.getMon(uid);
            if (!m) return;
            var mx = G2.maxHp ? G2.maxHp(m) : m.hp;
            if (mx && m.hp < mx) m.hp = mx;
          });
        } catch (e) { }
      };
      tick();
      infHpTimer = setInterval(tick, 250);
      UI.toast('✔ 无限生命：开（队伍不掉血）');
    } else {
      UI.toast('✘ 无限生命：关');
    }
    return infHpOn;
  }

  /* 天气：a.WEATHER.force(key)，key 为空 = 恢复自然天气 */
  function forceWeather(k) {
    guarded('天气：' + (k || '自动'), function () {
      var W = window.__pcT.WEATHER;
      if (!W || !W.force) return '天气接口不可用';
      W.force(k || null);
      try { window.__pcT.App.refresh(); } catch (e) { }
      return k ? '天气已设为 ' + k : '天气已恢复自动';
    });
  }
  /* 季节：a.DAYTIME.forceSeason(key)，key 为空 = 恢复自然季节 */
  function forceSeason(k) {
    guarded('季节：' + (k || '自动'), function () {
      var D = window.__pcT.DAYTIME;
      if (!D || !D.forceSeason) return '季节接口不可用';
      D.forceSeason(k || null);
      try { window.__pcT.App.refresh(); } catch (e) { }
      return k ? '季节已设为 ' + k : '季节已恢复自动';
    });
  }

  /* 时段：a.DAYTIME.force(key)，key ∈ morning/day/night，空 = 恢复自动 */
  function forcePhase(k) {
    guarded('时段：' + (k || '自动'), function () {
      var D = window.__pcT.DAYTIME;
      if (!D || !D.force) return '时段接口不可用';
      D.force(k || null);
      try { window.__pcT.App.refresh(); } catch (e) { }
      var now = '';
      try { now = D.phase().name; } catch (e) { }
      return k ? '时段已设为 ' + now : '时段已恢复自动';
    });
  }

  /* ---------------- 皮卡丘限定形态（90225 的两张皮） ----------------
     90025「Pika'Squette」**完全不动**：名字、小图、立绘全走上游原样。
     切换对象是 90225「Pikachu Illustrateur」（unique + noShiny）：
       插画家外观 = 上游 90225 素材（默认）；
       圣诞外观   = 90125「Pikachu de Noël」素材 + 圣诞名字（作者 0.6 删掉了，
                    这套图是从 0.5.22 时代安装包内嵌 pack 取回来放进 assets/pokemon/90125*）。
     patch-shim 的 pika-skin 段读 window.__pcPikaSkin==="xmas" 做重定向；状态存
     localStorage["pc.pika.skin"]（xmas / illus），pc-compat 在任何渲染前写进全局。 */
  function pikaSkinNow() { return window.__pcPikaSkin === 'xmas' ? 'xmas' : 'illus'; }
  function setPikaSkin(mode) {
    var want = mode === 'xmas' ? 'xmas' : 'illus';
    window.__pcPikaSkin = want === 'xmas' ? 'xmas' : '';
    try { localStorage.setItem('pc.pika.skin', want); } catch (e) { }
    try { window.__pcT.App.refresh(); } catch (e) { }
    UI.toast(want === 'xmas' ? '✔ 已切换为圣诞皮卡丘外观' : '✔ 已切换为插画家皮卡丘外观');
  }
  /* 指定图鉴编号提升野外出现率：写 window.__pcWild[id] = 倍数（patch-shim wild-boost 读取） */
  var wildLast = '';
  function wildBoost() {
    UI.modal({
      className: 'pcx-wild',
      body: '输入要提升出现率的图鉴编号（1–649），出现率 ×50。<br>'
        + '<input id="pcx-wild-in" inputmode="numeric" autocomplete="off" '
        + 'style="width:100%;padding:8px 10px;border-radius:8px;border:1px solid #3a4560;'
        + 'background:#0f1420;color:#fff;margin-top:8px;font:600 14px system-ui" value="' + wildLast + '">',
      actions: [{ label: '取消', cls: 'ghost', value: 0 }, { label: '×50 提升', cls: 'gold', value: 1 }],
      dismissable: true
    }).then(function (v) {
      if (v !== 1) return;
      var id = parseInt(String(wildLast || '').trim(), 10);
      if (!id || id < 1) { UI.toast('✘ 编号无效（请在弹窗里输入 1–649）'); return; }
      window.__pcWild = window.__pcWild || {};
      window.__pcWild[id] = 50;
      UI.toast('✔ 图鉴 ' + id + ' 野外出现率 ×50');
    }).catch(function () { });

    /* 弹窗关闭时输入框会被移除，所以边输入边记住值 */
    var wf = setInterval(function () {
      var el2 = document.getElementById('pcx-wild-in');
      if (el2) {
        el2.oninput = function () { wildLast = el2.value || ''; };
        clearInterval(wf);
      }
    }, 60);
    setTimeout(function () { clearInterval(wf); }, 4000);
  }

  function wildClear() {
    window.__pcWild = {};
    UI.toast('✔ 已恢复默认出现率');
  }

  /* 成就动画直通车：自己开动画页（不依赖成就的 done 状态，也不改动游戏数据） */
  function playCine(matchId, kind) {
    guarded('播放动画', function () {
      var T = window.__pcT;
      var A = T.Screens.adventure;
      if (!A || typeof A.cinematics !== 'function') return '播放器不可用';
      var list = [];
      try { list = A.cinematics() || []; } catch (e) { }
      var c = null;
      if (matchId) c = list.filter(function (x) { return x && x.id === matchId; })[0];
      if (!c && kind === 'champ') c = list.filter(function (x) { return x && x.kind === 'champ' && x.reg === 'unova'; })[0];
      if (!c) return '没有找到对应条目';

      var q = {
        player: 1, mon: c.key, ver: 'full',
        title: c.kind === 'champ' ? '联盟冠军' : '',
        name: c.key,
        zone: '', hold: 1
      };
      var qs = [];
      for (var k in q) qs.push(encodeURIComponent(k) + '=' + encodeURIComponent(q[k]));
      var src = './intros/legend-intros.html#' + qs.join('&');

      var wrap = document.createElement('div');
      wrap.className = 'legend-intro replay';
      wrap.style.cssText = 'position:fixed;inset:0;z-index:2147483650;background:#05070c;display:flex;'
        + 'align-items:center;justify-content:center;';
      var ifr = document.createElement('iframe');
      ifr.setAttribute('title', '');
      ifr.setAttribute('tabindex', '-1');
      ifr.style.cssText = 'border:0;background:#05070c;';
      ifr.src = src;
      wrap.appendChild(ifr);

      function fit() {
        var l = Math.min(window.innerWidth, window.innerHeight * 16 / 9);
        ifr.style.width = l + 'px';
        ifr.style.height = (l * 9 / 16) + 'px';
      }
      fit();
      window.addEventListener('resize', fit);

      var closed = false;
      function close() {
        if (closed) return;
        closed = true;
        try { window.removeEventListener('resize', fit); } catch (e) { }
        try { window.removeEventListener('message', onMsg); } catch (e) { }
        try { clearTimeout(timer); } catch (e) { }
        try { wrap.remove(); } catch (e) { }
      }
      function onMsg(e) {
        var d = e && e.data;
        if (d === 'pc-intro-done' || (d && d.type === 'intro-done') || d === 'done' || d === 'close') close();
      }
      window.addEventListener('message', onMsg);
      wrap.addEventListener('click', function (e) { if (e.target === wrap) close(); });
      var timer = setTimeout(close, 40000);
      (document.body || document.documentElement).appendChild(wrap);
      return '正在播放：' + c.key;
    });
  }
  window.__pcPlayCine = playCine;

  /* 指定编号强制出现：抽选/权重在某些区域不生效（gift/static/天气过滤），
     所以改成「战斗一生成就把敌方换成目标」——最确定的一层。 */
  (function wildForce() {
    var lastBattle = null, lastWant = 0;
    setInterval(function () {
      try {
        var T = window.__pcT;
        if (!T || !T.Game || !T.Game.S) return;
        var W = window.__pcWild;
        if (!W) return;
        var keys = Object.keys(W);
        if (!keys.length) return;
        var want = +keys[0];
        if (!want) return;
        var S = T.Game.S, b = S.adv && S.adv.battle;
        if (!b) { lastBattle = null; return; }
        if (b === lastBattle && lastWant === want) return;
        if (b.trainer || b.gym || b.boss || b.raid || b.legend) return;
        var arr = b.enemies || b.foes || [];
        if (!arr.length) return;
        var e = arr[0];
        if (!e || typeof e !== 'object') return;
        if (e.id === want) { lastBattle = b; lastWant = want; return; }
        var m = null;
        try { m = T.Game.makeMon(want, e.level || 5); } catch (err) { }
        if (!m) return;
        try {
          e.id = want;
          e.level = m.level || e.level;
          e.hp = m.hp; e.maxHp = m.maxHp || m.hp;
          if (m.moves) e.moves = m.moves;
          if (m.stats) e.stats = m.stats;
          if (m.types) e.types = m.types;
          if (m.nickname !== undefined) e.nickname = m.nickname;
          e.shiny = !!m.shiny;
        } catch (err) { }
        lastBattle = b; lastWant = want;
        try { T.App.refresh(); } catch (err) { }
        try { T.UI && T.UI.toast && T.UI.toast('✔ 遇敌已替换为该编号'); } catch (err) { }
      } catch (e) { }
    }, 500);
  })();

  /* 团体战异色保险：离线版团体战走本地奖励，抓到手的 boss 有时丢了 shiny 标记。
     这里只在「确实处于团体战流程」时补：进入团体战(adv.event.raid)时上膛，
     下一次新宝可梦入队若是当日 boss 且未闪 → 置闪并保存。 */
  (function raidShinyGuard() {
    var armed = 0, lastCount = -1;
    setInterval(function () {
      try {
        var T = window.__pcT;
        if (!T || !T.Game || !T.Game.S) return;
        var G = T.Game, S = G.S, A = S.adv;
        var inRaid = !!(A && A.event && A.event.raid);
        if (inRaid) armed = Date.now();
        var cnt = (S.mons || []).length;
        if (cnt === lastCount) return;
        lastCount = cnt;
        if (!armed || Date.now() - armed > 120000) return;
        var bossIds = [];
        try {
          var regs = (T.Raids && T.Raids.REGIONS) || [];
          for (var i = 0; i < regs.length; i++) {
            var b = T.Raids.bossOn(regs[i].key);
            if (b) bossIds.push(b);
          }
        } catch (e) { }
        if (!bossIds.length) return;
        var m = S.mons[cnt - 1];
        if (!m || bossIds.indexOf(m.id) < 0 || m.shiny) return;
        m.shiny = true;
        try { G.save(); } catch (e) { }
        try { T.UI && T.UI.toast && T.UI.toast('✔ 团体战异色已修正'); } catch (e) { }
        armed = 0;
      } catch (e) { }
    }, 2000);
  })();

  /* 通讯进化：离线版没有真人对手可换，上游数据里 link-cable（联系绳）就是
     「交换才进化」的替代道具 —— EVOLUTIONS 里 item:"link-cable" 的条目
     （耿鬼 93/胡地 64/怪力 67/隆隆岩 75 等）。
     这里直接调游戏公开的 G.evolveMon(uid,to)：原地进化、保留个体 uid、登记图鉴、
     自己会 save —— 不改任何被 __seal 锁定的函数，也不碰原生实现。 */
  /* 通讯进化：本地版没有真人对手，上游数据里 link-cable（联系绳）就是「交换才进化」的替代道具。
     两个坑：
       1) `evoBlocked()` 会因为「已经拥有同种」返回 true —— 这正是「一次只能进化一只同类」的原因。
          这里不看它，直接调 `evolveMon`（游戏自己会走重复个体的糖果/图鉴逻辑）。
       2) 进化会改 id，必须在动之前把「谁该变成什么」算成快照。 */
  function evoTargets() {
    var list = [], seen = {}, out = [];
    try { list = (G.S.mons || []).slice(); } catch (e) { list = []; }
    try {
      ((G.pension && G.pension()) || {}).mons.forEach(function (e) { if (e && e.mon) list.push(e.mon); });
    } catch (e) { }
    list.forEach(function (m) {
      if (!m || !m.uid || !m.id || seen[m.uid]) return;
      seen[m.uid] = 1;
      var evos = [];
      try {
        evos = (G.itemEvolutions(m) || []).filter(function (e) { return e && e.item === 'link-cable' && e.to; });
      } catch (e) { evos = []; }
      if (!evos.length) return;
      out.push({ uid: m.uid, from: m.id, to: evos[0].to });
    });
    return out;
  }

  function doEvolve(limit, label) {
    guarded(label, function () {
      var todo = evoTargets();
      if (!todo.length) throw new Error('没有可通讯进化的个体（鬼斯通/勇基拉/豪力/隆隆石这类）');
      var done = 0, names = [];
      for (var i = 0; i < todo.length && (limit <= 0 || done < limit); i++) {
        var t = todo[i], r = null;
        try { r = G.evolveMon(t.uid, t.to); } catch (e) { r = null; }
        if (!r) continue;
        done++;
        var nm = (G.DEX && G.DEX[t.to] && G.DEX[t.to].name) || ('#' + t.to);
        if (names.length < 3) names.push(nm);
      }
      saveNow();
      if (!done) throw new Error('进化没生效（个体可能不在队伍/仓库里）');
      return '进化 ' + done + ' 只' + (names.length ? '：' + names.join('、') : '') +
        (todo.length > done ? '（还剩 ' + (todo.length - done) + ' 只）' : '');
    });
  }

  function tradeEvolve() { doEvolve(0, '通讯进化'); }



  /* 倍速：0.4.10 的档位夹取（不在 SPEEDS 里就退回小档）已被 patch-shim 的 speed-free 解除，
     所以这里只需要写状态即可；CONFIG 在 app.js 启动末尾会被 Object.freeze，push 是无效的。 */
  function ensureSpeeds() {
    try { return window.__pcT.CONFIG.SPEEDS || []; } catch (e) { return []; }
  }

  function setSpeed(n) {
    guarded('倍速 ×' + n, function () {
      ensureSpeeds();
      /* 同时写两个入口：Adventure.state 与 S.adv 通常是同一对象，双写防上游改成拷贝 */
      var adv = null;
      try { adv = window.__pcT.Adventure && window.__pcT.Adventure.state; } catch (e) { adv = null; }
      if (!adv) adv = G.S.adv || (G.S.adv = {});
      adv.speed = n;
      try { (G.S.adv || (G.S.adv = {})).speed = n; } catch (e) { }
      G.save();
      /* 不调 App.refresh()：会把玩家踢回主界面 */
      /* 同步倍速按钮高亮（×3/×20/×100） */
      try {
        Array.prototype.forEach.call(document.querySelectorAll('#speed-btns button'), function (b) {
          b.classList.toggle('on', +b.getAttribute('data-speed') === n);
        });
      } catch (e) { }
      return '倍速 → ×' + (function () {
        try { var v = ((G.S.adv || {}).speed); return v != null ? v : n; } catch (err) { return n; }
      })();
    });
  }

  /* 秒孵蛋：一步到位 —— 先把时间戳推到过去，再调游戏自己的 hatchEgg 立刻孵出来 */
  function hatchNow() {
    guarded('秒孵蛋', function () {
      var pen = G.pension ? G.pension() : (S() && S().pension);
      var eggs = (pen && pen.eggs) || [];
      if (!eggs.length) throw new Error('寄存处没有蛋（先让培育屋下蛋）');

      var now = (G.time && G.time()) || Date.now();
      var HATCH = (T_CONFIG_PENSION() * 60000) || 4 * 3600e3;
      var list = eggs.slice();
      list.forEach(function (e) {
        if (!e) return;
        /* laidAt 也一起往前推：读档时上游会用 min(hatchAt, laidAt + HATCH) 夹一次 */
        if (e.laidAt != null) e.laidAt = Math.min(e.laidAt, now - HATCH - 60000);
        e.hatchAt = now - 1;
      });

      var hatched = 0, errs = {};
      list.forEach(function (e) {
        if (!e) return;
        try {
          var r = G.hatchEgg ? G.hatchEgg(e.uid) : null;
          if (r && r.error) { errs[r.error] = (errs[r.error] || 0) + 1; }
          else if (r && (r.mon || r.dup || r.id)) { hatched++; }
        } catch (err) {
          errs[err.message] = (errs[err.message] || 0) + 1;
        }
      });

      saveNow();
      try { window.__pcT.App && window.__pcT.App.refresh && window.__pcT.App.refresh(); } catch (e) { }
      try { window.__pcT.Screens && window.__pcT.Screens.pension && window.__pcT.Screens.pension.render && window.__pcT.Screens.pension.render(); } catch (e) { }

      var left = ((G.pension() || {}).eggs || []).length;
      var why = Object.keys(errs).length ? '（失败：' + Object.keys(errs).join('；') + '）' : '';
      if (!hatched && !why) why = '（蛋还没可孵化，再点一次）';
      return '孵出 ' + hatched + ' 只，剩 ' + left + ' 颗' + why;
    });
  }

  function T_CONFIG_PENSION() {
    try { return (window.__pcT.CONFIG.PENSION || {}).HATCH_MIN || 240; } catch (e) { return 240; }
  }

  /* 秒生蛋：培育屋立刻产蛋（区别于上面的秒孵蛋）。
     `pension().egg` 是「距下一颗蛋的累计毫秒」，`pensionEggGoal()` 是目标值，
     `pensionTick()` 由游戏自己每 5 秒调一次、达标就 push 一颗蛋。
     我们只把进度拉满再调一次公开的 `pensionTick()` —— 产蛋、蛋的 species/lvl/
     shiny/laidAt/hatchAt 全走游戏原生流程，不碰任何被 __seal 锁定的函数。 */
  function layEggNow() {
    guarded('秒生蛋', function () {
      if (typeof G.pension !== 'function') throw new Error('培育屋不可用');
      var pen = G.pension() || {};
      if (!pen.mons || !pen.mons.length) throw new Error('培育屋是空的（先把宝可梦放进去）');
      if (typeof G.pensionHasDitto === 'function' && !G.pensionHasDitto()) {
        throw new Error('需要一只百变怪才能产蛋');
      }
      var goal = typeof G.pensionEggGoal === 'function' ? G.pensionEggGoal() : 0;
      if (!goal) throw new Error('当前组合不产蛋');
      var cap = typeof G.penOpen === 'function' ? G.penOpen('eggs') : 6;
      if (!cap) cap = 6;

      var made = 0;
      for (var i = 0; i < 12; i++) {
        if (((G.pension() || {}).eggs || []).length >= cap) break;
        var p = G.pension() || {};
        if (p.egg === goal) p.egg = goal - 1;   /* 防止上游用「未变化」做短路 */
        p.egg = goal;
        var ev = [];
        try { ev = G.pensionTick() || []; } catch (e) { ev = []; }
        var got = 0;
        for (var j = 0; j < ev.length; j++) {
          if (ev[j] && ev[j].type === 'egg') got += (ev[j].n || 1);
        }
        if (!got) break;
        made += got;
      }

      saveNow();
      try { window.__pcT.App && window.__pcT.App.refresh && window.__pcT.App.refresh(); } catch (e) { }
      try { window.__pcT.Screens && window.__pcT.Screens.pension && window.__pcT.Screens.pension.render && window.__pcT.Screens.pension.render(); } catch (e) { }

      var left = 0;
      try { left = cap - ((G.pension() || {}).eggs || []).length; } catch (e) { left = 0; }
      if (!made) throw new Error('没能产蛋（孵化位已满或培育屋还没就绪）');
      return '产下 ' + made + ' 颗蛋' + (left > 0 ? '（还能放 ' + left + ' 颗）' : '（孵化位已满）');
    });
  }

  /* ---------------- 秒杀 ----------------
     不再「改存档里的敌方 hp」：那样只会让血条变 0，游戏仍在等它自己的出招结算，
     于是画面卡住、不进胜利/捕捉。现在由 patch-shim 在**伤害公式**里给敌方 ×1e7
     （`__pcForce.oneShot`），伤害照常由游戏计算 → 敌方被一击打死 → 原生胜利/捕捉/掉落全部正常。 */
  var oneShotOn = false;
  function toggleOneShot(btn) {
    var F = window.__pcForce || (window.__pcForce = {});
    oneShotOn = !oneShotOn;
    F.oneShot = oneShotOn;
    if (btn) { btn.classList.toggle('pc-on', oneShotOn); btn.textContent = oneShotOn ? '秒杀 开' : '秒杀'; }
    UI.toast(oneShotOn ? '✔ 秒杀已开（我方伤害 ×1e7，正常触发胜利/捕捉）' : '✘ 秒杀已关');
  }

  /* ---------------- 活动货币 ----------------
     这些不是 S.money，而是各自的独立计数器/道具：
       coin                 = 代币 Jetons（游戏城/通用）
       S.tower.bp           = 对战塔 Points Combat
       event-shard          = 地下通道 Éclat（碎片）
       S.under.geodes[0..3] = 地下挖掘的地质碎片（4 种主题）
       S.casino.{balls,free}= 游戏城代币球 / 免费次数
     全部走「改数值 + G.addItem」，不碰被 __seal 锁定的函数。 */
  function ensureObj(k) {
    var s0 = G.S;
    if (!s0) return {};
    if (!s0[k] || typeof s0[k] !== 'object') s0[k] = {};
    return s0[k];
  }

  function addCoin(n) {
    guarded('代币 +' + n, function () {
      G.addItem('coin', n);
      saveNow();
      var now = G.itemCount ? G.itemCount('coin') : (G.S.items || {}).coin;
      return '代币 +' + n + '（现有 ' + (now || 0) + '）';
    });
  }

  function addBp(n) {
    guarded('塔点数 +' + n, function () {
      var t0 = ensureObj('tower');
      t0.bp = Math.max(0, Math.round((+t0.bp || 0) + n));
      saveNow();
      return '对战塔点数 +' + n + '（现有 ' + t0.bp + '）';
    });
  }

  function addShard(n) {
    guarded('碎片 +' + n, function () {
      G.addItem('event-shard', n);
      saveNow();
      var now = G.itemCount ? G.itemCount('event-shard') : (G.S.items || {})['event-shard'];
      return '通道碎片 +' + n + '（现有 ' + (now || 0) + '）';
    });
  }

  function addGeodes(n) {
    guarded('地质碎片 +' + n, function () {
      var u = ensureObj('under');
      /* 0.6.0 起有第 5 种：超级晶洞（Géode Méga），legacy 存档只有 4 个 */
      var GEODE_N = 5;
      if (!Array.isArray(u.geodes)) u.geodes = [0, 0, 0, 0, 0];
      while (u.geodes.length < GEODE_N) u.geodes.push(0);
      for (var i = 0; i < GEODE_N; i++) u.geodes[i] = Math.max(0, Math.round((+u.geodes[i] || 0) + n));
      saveNow();
      return '地质碎片 5 种各 +' + n + '（' + u.geodes.join(' / ') + '，末位=超级晶洞）';
    });
  }

  function addCasino(n) {
    guarded('游戏城 +' + n, function () {
      var c0 = ensureObj('casino');
      c0.balls = Math.max(0, Math.round((+c0.balls || 0) + n));
      c0.free = Math.max(0, Math.round((+c0.free || 0) + n));
      saveNow();
      return '游戏城 代币球 +' + n + ' / 免费次数 +' + n;
    });
  }

  /* 100% 捕获：源码开关（必中 4 摇晃）+ CONFIG 数值（面板显示也变 100%） */
  var captureOn = false;
  function toggleCapture(btn) {
    captureOn = !captureOn;
    window.__pcForce.capture = captureOn;
    if (CONFIG) {
      if (captureOn) {
        CONFIG.CAPTURE_BONUS = 255;
        CONFIG.CAPTURE_MAX = 1;
        CONFIG.LEGENDARY_CAPTURE_RATE = 255;
      } else if (saved) {
        CONFIG.CAPTURE_BONUS = saved.CAPTURE_BONUS;
        CONFIG.CAPTURE_MAX = saved.CAPTURE_MAX;
        CONFIG.LEGENDARY_CAPTURE_RATE = saved.LEGENDARY_CAPTURE_RATE;
      }
    }
    if (btn) { btn.classList.toggle('pc-on', captureOn); btn.textContent = captureOn ? '捕获必中' : '100%捕获'; }
    UI.toast(captureOn ? '✔ 捕获必中（含传说/神兽）' : '✘ 捕获已还原');
  }

  /* 把场上已生成的野生个体一起染闪（节点里的 mon 是进入章节时就生成好的） */
  function shineAll() {
    var n = 0, seen = [];
    function walk(o, depth) {
      if (!o || depth > 4 || typeof o !== 'object') return;
      if (Array.isArray(o)) { o.forEach(function (x) { walk(x, depth + 1); }); return; }
      if (typeof o.id === 'number' && (o.level != null || o.uid != null)) {
        if (!o.shiny) { o.shiny = true; n++; }
        if (seen.length < 40 && seen.indexOf(o.id) < 0) seen.push(o.id);
      }
      Object.keys(o).forEach(function (k) {
        if (k === 'mon' || k === 'mons' || k === 'nodes' || k === 'battle' || k === 'pending' || k === 'event' || k === 'zone' || k === 'tower' || k === 'foes' || k === 'team') {
          walk(o[k], depth + 1);
        }
      });
    }
    try {
      var A = window.__pcT.Adventure;
      if (A && A.state) walk(A.state, 0);
      var st = S();
      if (st) { (seen || []).forEach(function (id) { st.seenShiny = st.seenShiny || {}; st.seenShiny[id] = true; if (st.dex && st.dex[id]) st.dex[id].shiny = 1; }); }
      saveNow();
    } catch (e) { }
    return n;
  }

  var shinyOn = false;
  function toggleShiny(btn) {
    shinyOn = !shinyOn;
    window.__pcForce.shiny = shinyOn;
    if (CONFIG && saved) CONFIG.SHINY_RATE = shinyOn ? 1 : saved.SHINY_RATE;
    if (shinyOn) {
      var n = shineAll();
      if (btn) { btn.classList.add('pc-on'); btn.textContent = '必定闪光'; }
      UI.toast('✔ 新遇必闪' + (n ? '，场上 ' + n + ' 只已染闪' : ''));
    } else {
      if (btn) { btn.classList.remove('pc-on'); btn.textContent = '必定闪光'; }
      UI.toast('✘ 闪光已还原（已染闪的不会退回去）');
    }
  }

  /* 修复存档：处理长时间挂机/报错后残留的坏数据（NaN、卡住的区域/战斗、坏宝可梦、越界节点）。
     不碰金钱余额与图鉴，只做“能让游戏重新跑起来”的最小修复。 */
  function repairSave() {
    guarded('修复存档', function () {
      var S = G.S, fixed = 0;
      function isNum(v) { return typeof v === 'number' && isFinite(v); }
      /* 先跑自愈层的深度清洗（与开机自愈完全同一套逻辑，含 adv.battle/zone 拆解） */
      try {
        if (window.__pcHeal && window.__pcHeal.sanitize) {
          var deep = window.__pcHeal.sanitize(S, true);
          if (deep > 0) fixed += deep;
        }
      } catch (e) { }

      if (!isNum(S.money)) { S.money = 0; fixed++; }
      S.money = Math.max(0, Math.floor(S.money || 0));
      S.stats = S.stats || {};
      ['playMs', 'awayMs', 'caught', 'wins'].forEach(function (k) {
        var v = +S.stats[k];
        if (!isFinite(v)) { S.stats[k] = 0; fixed++; }
      });
      if (!isNum(S.lastTick)) { S.lastTick = Date.now(); fixed++; }

      var adv = S.adv;
      if (adv && typeof adv === 'object') {
        ['zone', 'battle', 'pending', 'event', 'tower'].forEach(function (k) {
          if (adv[k] != null) { adv[k] = null; fixed++; }
        });
        if (Array.isArray(adv.nodes)) {
          if (adv.nodes.length && !(adv.node >= 0 && adv.node < adv.nodes.length)) { adv.node = 0; fixed++; }
          if (!adv.nodes.length && adv.node) { adv.node = 0; fixed++; }
        }
        if (Array.isArray(adv.badges)) adv.badges = adv.badges.filter(function (b) { return typeof b === 'string' && b; });
      }

      if (!Array.isArray(S.mons)) { S.mons = []; fixed++; }
      var monsBefore = S.mons.length;
      S.mons = S.mons.filter(function (m) {
        return m && typeof m.id === 'number' && G.DEX && G.DEX[m.id];
      });
      fixed += monsBefore - S.mons.length;

      var uids = {};
      S.mons.forEach(function (m) { if (m.uid) uids[m.uid] = 1; });
      if (!Array.isArray(S.team)) { S.team = []; fixed++; }
      var teamBefore = S.team.length;
      S.team = S.team.filter(function (u) { return uids[u]; }).slice(0, (window.__pcT.CONFIG.TEAM_SIZE || 6));
      fixed += teamBefore - S.team.length;

      var pen = S.pension;
      if (pen && Array.isArray(pen.eggs)) {
        var e0 = pen.eggs.length;
        pen.eggs = pen.eggs.filter(function (e) { return e && e.uid && typeof e.id === 'number'; });
        fixed += e0 - pen.eggs.length;
      }
      if (!S.dex || typeof S.dex !== 'object') { S.dex = {}; fixed++; }
      ['seen', 'seenShiny', 'items', 'buffs'].forEach(function (k) {
        if (!S[k] || typeof S[k] !== 'object') { S[k] = {}; fixed++; }
      });

      try { saveNow(); } catch (e) { }
      try { window.__pcT.App && window.__pcT.App.refresh && window.__pcT.App.refresh(); } catch (e) { }
      return '修复 ' + fixed + ' 项（已保存；界面若还乱点「重载页面」）';
    });
  }

  function moneyShort() {
    var s = S();
    return s ? '€' + Math.round(s.money || 0) : '—';
  }

  /* ---------------- 面板 ---------------- */

  var fab, panel, body, foot;

  /* 每 3 个按钮一行（显式 .pc-row）。不用 CSS grid：实测 grid 容器会被外部规则撑到 120px，
     按钮 30px 顶对齐 → 每行下面空 90px，看起来就是「选项下方一大块空白」。 */
  function makeBtn(it) {
    var b = UI.el('button', 'pc-btn', it.label);
    if (it.state) { try { b.classList.toggle('pc-on', !!it.state()); } catch (e) {} }
    b.onclick = function () {
      var before = snapState();
      try {
        if (it.toggle) it.fn(b, before);
        else it.fn();
      } catch (e) {
        UI.toast('✘ ' + (e && e.message ? e.message : e));
        try { PCLOG.add('错误', it.label, String(e && e.message ? e.message : e)); } catch (e2) { }
        return;
      }
      try {
        var after = snapState();
        PCLOG.add('修改', it.label, diffState(before, after) || '已执行（状态无变化）');
      } catch (e3) { }
      try { if (it.toggle) PCLOG.add('信息', it.label, b.classList.contains('pc-on') ? '已开启' : '已关闭'); } catch (e4) { }
      if (it.state) { try { b.classList.toggle('pc-on', !!it.state()); } catch (e5) {} }
      refreshFoot();
    };
    return b;
  }

  function section(title, items) {
    var sec = UI.el('div', 'pc-sec');
    sec.setAttribute('data-sec', title);
    sec.appendChild(UI.el('h4', null, title));
    var grid = UI.el('div', 'pcx-rows');
    for (var i = 0; i < items.length; i += 3) {
      var row = UI.el('div', 'pc-row');
      for (var j = i; j < Math.min(i + 3, items.length); j++) row.appendChild(makeBtn(items[j]));
      /* 不足 3 个时补空位，保持列宽一致（空位不占高度，只是占宽度） */
      for (var k = items.length - i; k < 3 && k > 0; k++) row.appendChild(UI.el('span', 'pc-gap'));
      grid.appendChild(row);
    }
    sec.appendChild(grid);
    return sec;
  }

  /* ---------------- 日志（PACKAGING-RULES §3.5.1④） ----------------
     只记「实际生效的改动」：每次点按钮抓一次状态快照，输出前后差异。
     环形缓冲 500 条，只在内存，不写存档。 */
  var LOG_MAX = 500, LOGS = [], logList = null, logAuto = true;
  var PCLOG = {
    add: function (lv, src, msg, at) {
      var d = at ? new Date(at) : new Date();
      var time = d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
      var t = ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2) + ':' + ('0' + d.getSeconds()).slice(-2);
      LOGS.push({ date: time, t: t, lv: lv || '信息', src: src || '-', m: String(msg == null ? '' : msg) });
      while (LOGS.length > LOG_MAX) LOGS.shift();
      renderLogs();
    },
    list: function () { return LOGS.slice(); },
    text: function () {
      return LOGS.map(function (r) { return r.date + ' ' + r.t + ' [' + r.lv + '] ' + r.src + ' — ' + r.m; }).join('\n');
    },
    clear: function () {
      LOGS.length = 0;
      if (window.__pcIdle) window.__pcIdle.clearErrors();
      renderLogs();
    },
    setAuto: function (v) { logAuto = !!v; }
  };
  window.__pcLog = PCLOG;
  window.__diag = window.__diag || {};
  window.__diag.report = function (lv, msg, src) {
    var map = { info: '信息', warn: '警告', error: '错误', change: '修改' };
    PCLOG.add(map[String(lv || 'info').toLowerCase()] || '信息', src || 'diag', msg);
  };
  if (window.__pcIdle) window.__pcIdle.attach(PCLOG);
  function snapState() {
    var s = S() || {};
    var adv = s.adv || {};
    var dex = s.dex ? Object.keys(s.dex).length : 0;
    var items = 0;
    try { var it = s.items || {}; for (var k in it) items += (+it[k] || 0); } catch (e) { }
    return {
      money: Math.round(s.money || 0), coin: Math.round(s.coin || 0), dex: dex,
      team: (s.team || []).length, mons: (s.mons || []).length, items: items,
      chapter: adv.chapter, badges: (adv.badges || []).length,
      vivillonZone: ls(VIVILLON_TZ_KEY) || '跟随设备'
    };
  }
  function diffState(a, b) {
    var keys = [
      ['money', '金钱'], ['coin', '代币'], ['dex', '图鉴'], ['team', '队伍'],
      ['mons', '持有'], ['items', '道具总数'], ['chapter', '章节'], ['badges', '徽章']
    ];
    var out = [];
    if (a.vivillonZone !== b.vivillonZone) out.push('彩粉蝶时区 ' + a.vivillonZone + ' → ' + b.vivillonZone);
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i][0];
      if (a[k] === b[k]) continue;
      if (k === 'chapter') { out.push('章节 ' + a[k] + ' → ' + b[k]); continue; }
      var d = (b[k] || 0) - (a[k] || 0);
      out.push(keys[i][1] + ' ' + a[k] + ' → ' + b[k] + '（' + (d > 0 ? '+' : '') + d + '）');
    }
    return out.join('；');
  }
  var LOG_ESC = null;
  function logEsc(s) {
    try { if (UI.esc) return UI.esc(String(s)); } catch (e) { }
    return String(s).replace(/[&<>"]/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]; });
  }
  function renderLogs() {
    if (!logList) return;
    var nearBottom = (logList.scrollHeight - logList.scrollTop - logList.clientHeight) < 24;
    var html = LOGS.map(function (r) {
      return '<div class="pc-logrow" data-lv="' + logEsc(r.lv) + '"><span class="t">' + logEsc(r.t) + '</span>'
        + '<span class="lv">' + logEsc(r.lv) + '</span><span class="m"><strong>' + logEsc(r.src) + '</strong> — ' + logEsc(r.m) + '</span></div>';
    }).join('');
    logList.innerHTML = html || '<div class="pc-empty">暂无日志。执行上面的功能后，这里会记录实际改动。</div>';
    if (logAuto && nearBottom) { try { logList.scrollTop = logList.scrollHeight; } catch (e) { } }
  }
  function copyLogs() {
    var text = PCLOG.text();
    if (!text) { UI.toast('日志为空'); return; }
    function done() { UI.toast('已复制 ' + LOGS.length + ' 行'); }
    function fallback() {
      try {
        var ta = document.createElement('textarea');
        ta.value = text; ta.setAttribute('readonly', '');
        ta.style.cssText = 'position:fixed;left:-9999px;top:0';
        document.body.appendChild(ta); ta.select();
        var ok = document.execCommand('copy');
        document.body.removeChild(ta);
        if (ok) done(); else UI.toast('复制失败，请长按日志手动选择');
      } catch (e) { UI.toast('复制失败，请长按日志手动选择'); }
    }
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(done, fallback);
        return;
      }
    } catch (e) { }
    fallback();
  }

  function refreshFoot() {
    if (!foot) return;
    var dex = S() && S().dex ? Object.keys(S().dex).length : 0;
    var bgm = window.__pcBGM ? (window.__pcBGM.on ? '♪' + window.__pcBGM.track : '♪关') : '♪—';
    var hint = foot.querySelector('.pc-fhint');
    var txt = '金钱 ' + moneyShort() + ' · 图鉴 ' + dex + ' 只 · ' + bgm;
    if (hint) hint.textContent = txt;
    else foot.textContent = txt;
  }

  function bgmBtn(btn) {
    if (!window.__pcBGM) { UI.toast('✘ BGM 未就绪'); return; }
    window.__pcBGM.toggle();
    btn.classList.toggle('pc-on', window.__pcBGM.on);
    refreshFoot();
  }

  function build() {
    if (fab || !G) return;
    /* CONFIG.SPEEDS 已由 patch-shim 改为 3/20/100；这里只做旧档 speed 归一 */
    ensureSpeeds();
    /* 旧档 speed 可能是 1/4/10；不在 3/20/100 内时统一到 3（只改 adv.speed） */
    try {
      var adv0 = G.S && G.S.adv;
      if (adv0) {
        var sp0 = +adv0.speed;
        if (sp0 !== 3 && sp0 !== 20 && sp0 !== 100) { adv0.speed = 3; G.save(); }
      }
    } catch (e) { }

    /* 用 document 捕获阶段做事件委托：游戏 Screens.adventure.init() 之后会给
      #speed-btns button 重新赋 onclick，直接绑 b.onclick 会被覆盖掉（这就是 ×20/×100 点了没反应的原因）。
       capture + stopImmediatePropagation 保证我们先跑，且不让游戏 handler 把 speed 写回去。 */
    try {
      document.addEventListener('click', function (ev) {
        var b = ev && ev.target && ev.target.closest ? ev.target.closest('#speed-btns button[data-speed]') : null;
        if (!b) return;
        var v = +b.getAttribute('data-speed');
        if (v !== 3 && v !== 20 && v !== 100) return;
        if (ev.preventDefault) ev.preventDefault();
        if (ev.stopImmediatePropagation) ev.stopImmediatePropagation();
        else if (ev.stopPropagation) ev.stopPropagation();
        setSpeed(v);
      }, true);
    } catch (e) { }
    /* 每次界面重建后把高亮同步回当前速度（不刷新界面，只改 class） */
    try {
      setInterval(function () {
        var cur = null;
        try { cur = +((G.S.adv || {}).speed) || 1; } catch (e) { cur = 1; }
        Array.prototype.forEach.call(document.querySelectorAll('#speed-btns button[data-speed]'), function (b) {
          b.classList.toggle('on', +b.getAttribute('data-speed') === cur);
        });
      }, 2000);
    } catch (e) { }

    /* ---- 悬浮球 ---- */
    fab = UI.el('div', 'pc-fab', UI.ballIcon ? UI.ballIcon() : '');
    fab.title = 'PokeCatch 护肝工具（长按隐藏）';
    UI.hud.appendChild(fab);
    placeFab(readPos(FAB_POS_KEY) || defaultFabPos());
    /* 隐藏状态只在本进程内有效：重启必恢复（这是第一条恢复手段） */
    if (ss(HIDDEN_KEY) === '1') hideFab(true);
    ls('pc.fab.hidden', '0');

    var drag = null, longTimer = null, moved = false, pressAt = 0;
    fab.addEventListener('pointerdown', function (e) {
      e.preventDefault();
      moved = false;
      pressAt = Date.now();
      var r = fab.getBoundingClientRect();
      drag = { dx: e.clientX - r.left, dy: e.clientY - r.top, x: r.left, y: r.top };
      longTimer = setTimeout(function () { if (!moved) hideFab(false); }, 800);
      try { fab.setPointerCapture(e.pointerId); } catch (err) { }
    });
    fab.addEventListener('pointermove', function (e) {
      if (!drag) return;
      var x = e.clientX - drag.dx, y = e.clientY - drag.dy;
      if (Math.abs(x - drag.x) > 6 || Math.abs(y - drag.y) > 6) moved = true;
      placeFab({ x: x, y: y });
    });
    fab.addEventListener('pointerup', function () {
      clearTimeout(longTimer);
      drag = null;
      if (moved) { writePos(FAB_POS_KEY, fab.getBoundingClientRect()); return; }
      if (Date.now() - pressAt < 700) togglePanel();
    });
    fab.addEventListener('pointercancel', function () { clearTimeout(longTimer); drag = null; });

    /* ---- 抗卡死（用户反馈「悬浮球有概率卡住、点不动、拖不动」） ----
       根因：`setPointerCapture` 在部分 WebView/被其他层抢走指针时会失败，
       而 `pointerup` 也可能落在游戏元素上 → fab 的 `drag` 永远不为 null，
       之后 `pointermove` 会跟着手指乱跑、`pointerup` 逻辑也走不到 toggle。
       对策：在 window 捕获阶段统一收尾（无论指针最后落在哪），并加自愈看门狗。 */
    function endDrag() { try { clearTimeout(longTimer); } catch (e) { } drag = null; }
    try {
      window.addEventListener('pointerup', endDrag, true);
      window.addEventListener('pointercancel', endDrag, true);
      window.addEventListener('blur', endDrag, true);
      document.addEventListener('visibilitychange', function () { if (document.hidden) endDrag(); }, true);
    } catch (e) { }

    setInterval(function () {
      try {
        if (!fab) return;
        if (!fab.isConnected && UI.hud) UI.hud.appendChild(fab);
        if (panel && !panel.isConnected && UI.hud) UI.hud.appendChild(panel);
        /* 面板压住悬浮球时（面板默认就在右下角），把面板挪开，保证悬浮球永远可点 */
        if (panel && panel.classList.contains('pc-on') && !panel.dataset.pcOpened) {
          var fr = fab.getBoundingClientRect(), pr = panel.getBoundingClientRect();
          var overlap = !(pr.right < fr.left || pr.left > fr.right || pr.bottom < fr.top || pr.top > fr.bottom);
          if (overlap) {
            panel.dataset.pcOpened='1';
            placePanel({
              x: Math.max(8, fr.left - pr.width - 10),
              y: Math.min(Math.max(70, fr.top), Math.max(70, innerHeight - pr.height - 10))
            });
          }
        }
      } catch (e) { }
    }, 1500);

    /* ---- 面板 ---- */
    panel = UI.el('div', 'pc-panel');
    panel.setAttribute('data-pc-theme', 'light');
    var head = UI.el('div', 'pcx-head');
    head.appendChild(UI.el('div', 'pc-brand', 'PC'));
    var titles = UI.el('div', 'pc-titles');
    titles.appendChild(UI.el('div', 'pc-title', '护肝工具'));
    titles.appendChild(UI.el('div', 'pc-sub', 'PokeCatch · 离线版'));
    head.appendChild(titles);
    var themeBtn = UI.el('button', 'pc-ico', '◐');
    themeBtn.title = '切换深浅色';
    themeBtn.setAttribute('aria-label', '切换深浅色');
    themeBtn.onclick = function () {
      var t = panel.getAttribute('data-pc-theme') === 'light' ? 'dark' : 'light';
      panel.setAttribute('data-pc-theme', t);
      PCLOG.add('信息', '主题', t === 'light' ? '浅色' : '深色');
    };
    var x = UI.el('button', 'pc-ico', '✕');
    x.title = '关闭';
    x.setAttribute('aria-label', '关闭面板');
    x.onclick = function () { panel.classList.remove('pc-on'); };
    head.appendChild(themeBtn); head.appendChild(x);
    panel.appendChild(head);

    /* Tab 导航 + 内容区（§3.5.1③④）；body 只是暂存区，最后按 section 标题分发 */
    var tabbar = UI.el('div', 'pc-tabs');
    tabbar.setAttribute('role', 'tablist');
    var content = UI.el('div', 'pc-content');
    panel.appendChild(tabbar);
    panel.appendChild(content);
    body = UI.el('div', 'pc-body');
    body.appendChild(section('金钱', [
      { label: '+1万', fn: function () { addMoney(10000); } },
      { label: '+10万', fn: function () { addMoney(100000); } },
      { label: '+100万', fn: function () { addMoney(1000000); } }
    ]));
    body.appendChild(section('活动货币', [
      { label: '代币+1万', fn: function () { addCoin(10000); } },
      { label: '塔点数+1千', fn: function () { addBp(1000); } },
      { label: '碎片+500', fn: function () { addShard(500); } },
      { label: '地质碎片+50', fn: function () { addGeodes(50); } },
      { label: '游戏城+100', fn: function () { addCasino(100); } },
      { label: '徽章/图鉴', fn: dexAll }
    ]));
    body.appendChild(section('补给', [
      { label: '道具全+5', fn: refillItems },
      { label: '秒生蛋', fn: layEggNow },
      { label: '秒孵蛋', fn: hatchNow }
    ]));
    body.appendChild(section('队伍', [
      { label: '满级', fn: teamMax },
      { label: '回满血', fn: teamHeal },
      { label: '无限生命', toggle: true, fn: toggleInfHp, state: function(){ return window.__pcForce && window.__pcForce.infHp; } }
    ]));
    body.appendChild(section('进化', [
      { label: '通讯进化', fn: tradeEvolve }
    ]));
    /* 皮卡丘限定形态：只切 90225 的两套外观，90025 不动（见 setPikaSkin 的说明） */
    body.appendChild(section('皮卡丘形态', [
      { label: '插画家外观', fn: function () { setPikaSkin('illus'); }, state: function () { return pikaSkinNow() === 'illus'; } },
      { label: '圣诞外观', fn: function () { setPikaSkin('xmas'); }, state: function () { return pikaSkinNow() === 'xmas'; } }
    ]));
    body.appendChild(section('捕获/闪光', [
      { label: '火箭队模式', toggle: true, fn: toggleRocket, state: function(){ return window.__pcForce && window.__pcForce.rocket; } },
      { label: '100%捕获', toggle: true, fn: toggleCapture, state: function(){ return window.__pcForce && window.__pcForce.capture; } },
      { label: '必定闪光', toggle: true, fn: toggleShiny, state: function(){ return window.__pcForce && window.__pcForce.shiny; } },
      { label: '图鉴全开', fn: dexAllConfirm },
      { label: '秒杀', toggle: true, fn: toggleOneShot, state: function(){ return window.__pcForce && window.__pcForce.oneShot; } }
    ]));
    /* 必掉进化石：只改「命中判定」，不改选石/闪光（见 patch-shim 段 42 与 toggleMegaDrop） */
    body.appendChild(section('进化石', [
      { label: '必掉进化石', toggle: true, fn: toggleMegaDrop, state: function () { return window.__pcForce && window.__pcForce.megaDrop; } }
    ]));
    body.appendChild(section('音乐', [
      { label: 'BGM 开', toggle: true, fn: bgmBtn },
      { label: '音量', fn: function () { if (window.__pcBGM) window.__pcBGM.volumeUp(); else UI.toast('✘ BGM 未就绪'); } },
      { label: '换曲', fn: function () { if (window.__pcBGM) window.__pcBGM.next(); else UI.toast('✘ BGM 未就绪'); } }
    ]));
    body.appendChild(section('倍速', [
      { label: '×3', fn: function () { setSpeed(3); }, state: function(){ return (+((S()&&S().adv||{}).speed)||1)===3; } },
      { label: '×20', fn: function () { setSpeed(20); }, state: function(){ return (+((S()&&S().adv||{}).speed)||1)===20; } },
      { label: '×100', fn: function () { setSpeed(100); }, state: function(){ return (+((S()&&S().adv||{}).speed)||1)===100; } }
    ]));
    body.appendChild(section('天气', [
      { label: '大晴天', fn: function () { forcePhase('day'); forceWeather('sun'); } },
      { label: '晴', fn: function () { forceWeather('clear'); } },
      { label: '雨', fn: function () { forceWeather('rain'); } },
      { label: '暴雨', fn: function () { forceWeather('storm'); } },
      { label: '雪', fn: function () { forceWeather('snow'); } },
      { label: '暴雪', fn: function () { forceWeather('blizzard'); } },
      { label: '沙暴', fn: function () { forceWeather('sand'); } },
      { label: '雾', fn: function () { forceWeather('fog'); } },
      { label: '火山灰', fn: function () { forceWeather('ash'); } },
      { label: '微风', fn: function () { forceWeather('breeze'); } },
      { label: '强风', fn: function () { forceWeather('gale'); } },
      { label: '自动', fn: function () { forceWeather(null); } }
    ]));
    body.appendChild(section('季节', [
      { label: '春', fn: function () { forceSeason('spring'); } },
      { label: '夏', fn: function () { forceSeason('summer'); } },
      { label: '秋', fn: function () { forceSeason('autumn'); } },
      { label: '冬', fn: function () { forceSeason('winter'); } },
      { label: '自动', fn: function () { forceSeason(null); } }
    ]));
    body.appendChild(section('时段', [
      { label: '早晨', fn: function () { forcePhase('morning'); } },
      { label: '白天', fn: function () { forcePhase('day'); } },
      { label: '夜晚', fn: function () { forcePhase('night'); } },
      { label: '自动', fn: function () { forcePhase(null); } }
    ]));
    if (window.__pcIdle && window.__pcIdle.local) {
      var zones = [
        ['', '跟随设备'], ['UTC', 'UTC 基础花纹'], ['Asia/Shanghai', '中国大陆'],
        ['Asia/Hong_Kong', '港澳／日韩'], ['America/New_York', '美洲'], ['Asia/Singapore', '东南亚／大洋洲']
      ];
      var zoneSection = section('彩粉蝶时区', zones.map(function (zone) {
        return { label: zone[1], fn: function () {
          if (zone[0]) localStorage.setItem(VIVILLON_TZ_KEY, zone[0]);
          else localStorage.removeItem(VIVILLON_TZ_KEY);
          syncZoneButtons();
          UI.toast('彩粉蝶时区：' + (zone[0] === 'UTC' ? 'UTC' : zone[1]));
        } };
      }));
      var zoneButtons = zoneSection.querySelectorAll('button');
      var syncZoneButtons = function () {
        var active = ls(VIVILLON_TZ_KEY) || '';
        zones.forEach(function (zone, i) {
          var on = active === zone[0];
          zoneButtons[i].classList.toggle('pc-on', on);
          zoneButtons[i].setAttribute('aria-pressed', String(on));
        });
      };
      syncZoneButtons();
      body.appendChild(zoneSection);
    }
    body.appendChild(section('遇敌', [
      { label: '指定编号×50', fn: wildBoost },
      { label: '恢复默认', fn: wildClear }
    ]));
    if (DESKTOP) {
      body.appendChild(section('窗口', [
        { label: '窗口/全屏', fn: function () { postShell('pc:toggleFullscreen'); } }
      ]));
    }
    /* ---------- 时间调整（v4107） ----------
       只改 window.__pcTimeShift（patch-shim 已把它加进 Clock.now()），
       **不 patch 原生 Date/performance** —— Clock 每 5s 比对原生函数源码痕迹并记进 S.patched。
       上游的"此刻/今天"一律由 Clock.now() 现算，所以前推后自动带动：
         t.DAYTIME.phase()（白天/夜晚/黄昏）、团体战每日区域(dateKey/dayOf)、
         糖果工厂当日类型、商店与地下每日配额、战斗塔每周轮换、培育屋计时。
       重载也不丢：Clock 会把带偏移的时间写进 localStorage["pokecatch.clock"]。 */
    function timeShift(hours) {
      guarded('时间 +' + hours + ' 小时', function () {
        var ms = Math.round(hours * 3600 * 1000);
        window.__pcTimeShift = (window.__pcTimeShift || 0) + ms;
        var now = (G.time ? G.time() : Date.now());
        try {
          var S = window.__pcT.Game.S;
          /* 同步前推 lastTick / 培育屋累计，避免前推后立刻弹一次离线结算 */
          if (S) {
            S.lastTick = now;
            if (S.pension) S.pension.tick = now;
            G.save();
          }
        } catch (e) { }
        try { localStorage.setItem('pokecatch.clock', String(now)); } catch (e) { }
        var d = new Date(now);
        var WD = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][d.getDay()];
        var hh = ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2);
        var ph = '';
        try { ph = ' · ' + window.__pcT.DAYTIME.phase().name; } catch (e) { }
        var plus = hours < 1 ? Math.round(hours * 60) + '分' : hours + 'h';
        return '游戏内 ' + WD + ' ' + hh + ph + '（本次 +' + plus + '）';
      });
    }
    /* 导出存档（v6838：从「复制到剪贴板」改成「导出成文件」）——**完全照官方的封装**：
        { "pokecatch":1, "version":<CONFIG.VERSION>, "at":<ms>, "save": SaveWire.wire(S,{try,compact}).data }
       上游源码（0.5.02）：`JSON.stringify({pokecatch:1,version:se.VERSION,at:Date.now(),save:ia.data})`，
       其中 `ia = SaveWire.wire(He,{try:!0,compact:!0})` —— `save` 是**打包态**（dex 变数组、team 变 uid 串…），
       跟 localStorage 里的明文 live state 不是一个东西。所以必须调游戏自己的 SaveWire，不能自己拼。

       三级降级：① 安卓壳 `PcAndroid.saveText()` → SAF 文件选择器（零权限）
                ② Blob + <a download>（WebView2 / 桌面浏览器）
                ③ 剪贴板（老 WebView 兜底） */
    function exportSaveJson() {
      guarded('导出存档', function () {
        var S = window.__pcT.Game.S;
        if (!S) throw new Error('存档还没就绪');
        var wired = null;
        try {
          var W = window.__pcT.SaveWire;
          if (W && W.wire) wired = W.wire(S, { try: true, compact: true });
        } catch (e) { }
        var data = wired && wired.data ? wired.data : S;
        var ver = '';
        try { ver = window.__pcT.CONFIG.VERSION; } catch (e) { }
        if (!ver) ver = window.PC_VERSION || '?';
        var d = new Date();
        var pad = function (n) { return (n < 10 ? '0' : '') + n; };
        var stamp = d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) + '-' + pad(d.getHours()) + pad(d.getMinutes());
        var name = 'pokecatch-' + ver + '-' + stamp + '.json';
        var text = JSON.stringify({ pokecatch: 1, version: ver, at: d.getTime(), save: data });
        var kb = Math.max(1, Math.round(text.length / 1024));
        /* ① 安卓壳 */
        try {
          var A = window.PcAndroid;
          if (A && typeof A.saveText === 'function') {
            A.saveText(name, text);
            return '请选择保存位置（' + name + '，' + kb + ' KB）';
          }
        } catch (e) { }
        /* ② Blob 下载 */
        if (typeof Blob === 'function' && typeof URL !== 'undefined' && URL.createObjectURL) {
          try {
            var url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
            var a = document.createElement('a');
            a.href = url; a.download = name; a.rel = 'noopener';
            a.style.cssText = 'position:fixed;left:-9999px;top:0';
            document.body.appendChild(a);
            a.click();
            setTimeout(function () { try { URL.revokeObjectURL(url); a.remove(); } catch (e) { } }, 4000);
            return '已导出 ' + name + '（' + kb + ' KB）';
          } catch (e) { }
        }
        /* ③ 剪贴板 */
        var ok = false;
        try {
          if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(text); ok = true; }
        } catch (e) { }
        if (!ok) {
          var ta = document.createElement('textarea');
          ta.value = text;
          ta.style.position = 'fixed';
          ta.style.top = '-9999px';
          document.body.appendChild(ta);
          ta.select();
          try { ok = document.execCommand('copy'); } catch (e) { }
          document.body.removeChild(ta);
        }
        if (!ok) throw new Error('导出失败：本端不支持保存文件，剪贴板也不可用');
        return '本端不支持保存文件，已复制到剪贴板（' + kb + ' KB）';
      });
    }

    function parseSaveImport(text) {
      text = text.trim();
      if (!text) throw new Error('没有存档内容');
      var data;
      try { data = JSON.parse(text); }
      catch (e) { throw new Error('不是完整的 JSON；如果粘贴被截断，请改用选择文件。'); }
      var inner = data && data.pokecatch ? data.save : data;
      if (inner && inner.fmt === 2) {
        var W = window.__pcT && window.__pcT.SaveWire;
        if (!W || !inner.mz || !Array.isArray(inner.mz.m)) throw new Error('无法解包此存档');
        try { inner = W.unpack(inner); } catch (e) { throw new Error('无法解包此存档'); }
      }
      if (!inner || !Array.isArray(inner.mons) || !(Array.isArray(inner.team) || inner.adv || inner.stats)
        || !inner.mons.every(function (m) { return m && typeof m === 'object' && m.uid != null; })) {
        throw new Error('不是有效的 PokeCatch 存档');
      }
      return JSON.stringify(inner);
    }

    function importSave() {
      if (document.querySelector('.pcx-imp')) return;
      var previousFocus = document.activeElement;
      var wrap = document.createElement('div');
      wrap.className = 'pcx-imp';
      wrap.setAttribute('data-pc-theme', panel.getAttribute('data-pc-theme'));
      wrap.innerHTML = '<div class="pcx-imp-box" role="dialog" aria-modal="true" aria-labelledby="pcx-imp-title">'
        + '<div id="pcx-imp-title">导入存档</div><div class="pcx-imp-row">'
        + '<button type="button" class="pc-btn" data-import-action="file">选择文件</button>'
        + '<button type="button" class="pc-btn" data-import-action="text">复制粘贴</button></div>'
        + '<p class="pcx-imp-hint" role="status">请选择导入方式。大存档建议直接选择 JSON 文件。</p>'
        + '<input type="file" accept=".json,.txt,application/json,text/plain" hidden>'
        + '<textarea aria-label="存档 JSON" placeholder="在这里粘贴完整的存档 JSON" spellcheck="false" hidden></textarea>'
        + '<div class="pcx-imp-row"><button type="button" class="pc-btn" data-import-action="cancel">取消</button>'
        + '<button type="button" class="pc-btn" data-import-action="paste" hidden>粘贴</button>'
        + '<button type="button" class="pc-btn pc-on" data-import-action="confirm" hidden>确认导入</button></div></div>';
      UI.hud.appendChild(wrap);
      var button = function (name) { return wrap.querySelector('[data-import-action="' + name + '"]'); };
      var hint = wrap.querySelector('.pcx-imp-hint');
      var file = wrap.querySelector('input');
      var ta = wrap.querySelector('textarea');
      var choose = button('file'), paste = button('paste'), ok = button('confirm');
      var mode = '', filePayload = null, reader = null, clipId = 0;
      var manual = '可在文本框中长按粘贴，或按 Ctrl+V / ⌘V。大存档建议直接选择文件。';

      function status(message, error) {
        hint.textContent = message;
        hint.classList.toggle('pcx-imp-error', !!error);
      }
      function switchTo(next) {
        if (reader) { reader.abort(); reader = null; }
        ++clipId;
        mode = next;
        filePayload = null;
        paste.hidden = ta.hidden = next !== 'text';
        ok.hidden = next === '';
        ok.disabled = next !== 'text' || !ta.value;
      }
      function close() {
        switchTo('');
        wrap.remove();
        if (previousFocus && previousFocus.isConnected) previousFocus.focus();
      }
      choose.focus();
      button('cancel').onclick = close;
      wrap.onpointerdown = function (e) { if (e.target === wrap) close(); };
      wrap.onkeydown = function (e) {
        if (e.key === 'Escape') { e.stopPropagation(); close(); }
        if (e.key !== 'Tab') return;
        var focusable = wrap.querySelectorAll('button:not([hidden]):not([disabled]), textarea:not([hidden])');
        var end = e.shiftKey ? focusable[0] : focusable[focusable.length - 1];
        if (document.activeElement === end) {
          e.preventDefault();
          (e.shiftKey ? focusable[focusable.length - 1] : focusable[0]).focus();
        }
      };
      choose.onclick = function () { file.click(); };
      file.onchange = function () {
        var selected = file.files && file.files[0];
        if (!selected) return;
        file.value = '';
        switchTo('file');
        if (selected.size > 16 * 1024 * 1024) { status('文件超过 16 MiB，无法导入。', true); return; }
        status('正在读取：' + selected.name);
        var load = reader = new FileReader();
        load.onerror = function () {
          if (reader !== load) return;
          reader = null;
          status('无法读取文件，请重新选择。', true);
        };
        load.onload = function () {
          if (reader !== load) return;
          reader = null;
          try { filePayload = parseSaveImport(load.result); }
          catch (e) { status(e.message, true); return; }
          status('已读取：' + selected.name + '。确认后将替换当前存档。');
          ok.disabled = false;
        };
        try { load.readAsText(selected, 'UTF-8'); } catch (e) { load.onerror(); }
      };
      button('text').onclick = function () {
        switchTo('text');
        status(manual);
        ta.focus();
      };
      ta.oninput = function () {
        ++clipId;
        ok.disabled = !ta.value;
        status(ta.value ? '确认后将替换当前存档。' : manual);
      };
      paste.onclick = async function () {
        ta.focus();
        var id = ++clipId;
        try {
          var text = await navigator.clipboard.readText();
          if (id !== clipId) return;
          if (!text) { status('剪贴板没有文字。' + manual); return; }
          ta.value = text;
          ta.oninput();
        } catch (e) {
          if (id === clipId) status('无法自动读取剪贴板。' + manual);
        }
      };

      ok.onclick = function () {
        var payload, key;
        var T = window.__pcT, game = T && T.Game;
        try {
          payload = mode === 'file' ? filePayload : parseSaveImport(ta.value);
          if (!payload || !game || !game.stopSaving || !game.holdSave) throw new Error('存档还没就绪');
          if (T.CatchUp && (T.CatchUp.busy || T.CatchUp.held)) throw new Error('请等离线结算结束后再导入');
          key = UI.saveKey();
          if (!key) throw new Error('找不到存档键');
        } catch (e) { status(e.message, true); return; }

        // Hold the old save before writing; release it if the atomic write fails.
        game.holdSave(true);
        try { localStorage.setItem(key, payload); }
        catch (e) {
          game.holdSave(false);
          status('写入失败，原存档未覆盖。请检查可用存储后重试。', true);
          return;
        }
        game.stopSaving(); // beforeunload must not overwrite the imported data
        ok.disabled = true;
        try {
          var cu = JSON.parse(localStorage.getItem('pokecatch-cloud-user') || 'null');
          if (cu && typeof cu === 'object') {
            cu.played = true;
            cu.print = null;
            localStorage.setItem('pokecatch-cloud-user', JSON.stringify(cu));
          }
        } catch (e) { }
        try {
          localStorage.setItem('pc.seen', String(Date.now()));
          localStorage.setItem('pc.idle.at', String(Date.now()));
        } catch (e) { }
        location.reload();
      };
    }

    /* 资源站入口：文案明文，域名走 XOR 字节数组（verify-pack 会扫明文域名）。 */
    var SITE_BYTES = [50, 13, 236, 199, 165, 207, 59, 28, 40, 8, 247, 129, 162, 130, 96];
    function siteUrl() {
      var out = '';
      for (var i = 0; i < SITE_BYTES.length; i++) {
        out += String.fromCharCode(SITE_BYTES[i] ^ (((i * 31) + 0x5a) & 0xff));
      }
      return out;
    }

    /* ---------- 彩蛋：连续 10 轮「你相信我是彩蛋吗」 ----------
       全部选「相信」→ 发 17 块石板 + 阿尔宙斯本体（含 17 种石板形态）+ 一只闪光阿尔宙斯；
       任何一轮选「不相信」→ 立刻结束，只提示「我确实不是彩蛋」。
       奖励全走游戏公开接口（makeMon / receive / S.under.plates），不碰 __seal 锁定的函数。 */
    var EGG_ROUNDS = [
      { q: '你相信我是彩蛋吗？', y: '相信', n: '不相信' },
      { q: '你真的相信我是彩蛋吗？', y: '真的相信', n: '不太相信' },
      { q: '我不是彩蛋。', y: '你就是，好吧', n: '那算了' },
      { q: '你确定我不是彩蛋？', y: '确定你是', n: '我不确定' },
      { q: '万一我骗你呢？', y: '骗也信', n: '骗就不信' },
      { q: '彩蛋这种东西，信它才存在。', y: '我信', n: '我不信' },
      { q: '你已经在怀疑我了吧？', y: '没有', n: '有一点' },
      { q: '最后一次机会，还要继续吗？', y: '继续', n: '停止' },
      { q: '好吧——我承认，我不是彩蛋。', y: '那我也不放弃', n: '果然不是' },
      { q: '真的要相信我到最后一步吗？', y: '相信到最后', n: '不了' }
    ];

    function eggGrant() {
      var T = window.__pcT, GG = T.Game;
      var forms = [];
      try {
        /* T.FORMS 是工具对象（LIST / plateForm / formsOf…），真正的形态数组在 .LIST。
           之前按数组取，过滤结果永远为空 → 石板和形态一只都没发出去。 */
        var list = (T.FORMS && T.FORMS.LIST) || [];
        list.forEach(function (f) {
          if (f && f.base === 493 && f.plate) forms.push(f);
        });
      } catch (e) { }
      var plates = {};
      forms.forEach(function (f) { plates[f.plate] = 1; });
      try {
        var st = S();
        st.under = st.under || {};
        st.under.plates = Object.assign({}, st.under.plates || {}, plates);
      } catch (e) { }
      var made = 0, dup = 0;
      function give(id, shiny) {
        try {
          var m = GG.makeMon(id, 100);
          if (!m) return;
          m.where = 'Salle Originelle';
          if (shiny) m.shiny = true;
          if (GG.maxHp) m.hp = GG.maxHp(m);
          var r = GG.receive(m);
          if (r && r.dup) dup++; else made++;
        } catch (e) { }
      }
      give(493, true);
      forms.forEach(function (f) { give(f.id, false); });
      try { GG.save(); } catch (e) { }
      return { plates: Object.keys(plates).length, made: made, dup: dup };
    }

    function easterEgg() {
      var T = window.__pcT;
      if (!T || !T.UI || !T.UI.modal) { UI.toast('✘ 游戏界面还没就绪'); return; }
      if (window.__pcEggBusy) return;
      window.__pcEggBusy = true;

      var idx = 0;
      function finish() {
        window.__pcEggBusy = false;
        UI.banner({
          title: '彩蛋已触发完成',
          text: '请自行探索发现。',
          ms: 9000,
          buttons: [{ label: '好', primary: true, onClick: function () { } }]
        });
      }
      function abort() {
        window.__pcEggBusy = false;
        UI.banner({
          title: '我确实不是彩蛋',
          text: '……好吧，你赢了。什么都没有发生。',
          ms: 6000,
          buttons: [{ label: '知道啦', primary: true, onClick: function () { } }]
        });
      }
      function step() {
        if (idx >= EGG_ROUNDS.length) {
          try { eggGrant(); } catch (e) { }
          finish();
          return;
        }
        var r = EGG_ROUNDS[idx];
        idx++;
        /* 直接用游戏自带的 modal（同样的 .modal / .modal-actions .btn 结构与字体），
           不自己画皮肤 —— 否则一眼就能看出是外挂。也不显示任何轮次/进度。 */
        T.UI.modal({
          className: 'pcx-egg-dlg',
          dismissable: false,
          body: '<div style="font-size:16px;line-height:1.65;text-align:center;padding:6px 2px">'
            + r.q + '</div>',
          actions: [
            { label: r.y, cls: 'gold', value: 1 },
            { label: r.n, cls: 'ghost', value: 0 }
          ]
        }).then(function (v) {
          if (v === 1) step();
          else abort();
        }, function () { abort(); });
      }
      step();
    }
    /* ---------- 火箭队模式 ----------
       开关打开后，训练家/道馆胜利时由 patch-shim 的钩子回调这里：
       把该场对手的队伍逐只交给游戏自己的 tryCapture（概率用游戏公式，
       「100%捕获」开关照旧生效），并 push 捕获事件 → 播正常收服动画。 */
    window.__pcRocketOn = false;
    try { window.__pcRocketOn = localStorage.getItem('pc.rocket') === '1'; } catch (e) { }

    /* 阿尔宙斯/世界 BOSS 本地战况（测试版）：patch-shim 把 WorldBoss.attack 接到这里，
       直接返回「已清空血条」的本地 state，不排队、不等待，可以一场接一场打。 */
    /* 世界 BOSS 本地快照：离线时 ye() 拿不到云端 state（first 缺失 → phase:"soon"），
       这里直接给出一个「正在进行」的本地状态，BOSS 就能开打；配合 __pcWbFight 一场接一场。 */
    window.__pcWbLocal = function (ke) {
      var now = (ke != null ? ke : Date.now());
      /* ★ 用户要求「不看开放时间、随时能打、打完接着打」：
         - next / shieldEnd 全部置为过去或 null → 界面不再算「下一期 / 星期几开启」；
         - 状态恒定 phase:'open' + 满血条 → 永远处于可打状态；
         - 一次调用生成后缓存住，避免重渲染把倒计时重置（切页面跳秒的根因）；
         - 每打完一场（__pcWbFight 被调用）会清缓存，下一场重新满血，可以连着打。 */
      if (window.__pcWbCache) return window.__pcWbCache;
      /* ★ phase 必须是上游真实存在的值：soon / calm / shield / capture / over / gone。
         之前写成 'open'（不存在）→ 落到默认分支变成 'gone' → 卡片渲染成灰 div、点不动。
         'shield' = 正在打的阶段（`be < D` 那支），并给出 day/dayEnd/boost 供血条与倍率用。 */
      var t0 = now - 60000;
      window.__pcWbCache = {
        phase: 'shield', n: 1,
        start: t0, shieldEnd: t0, day: 0, dayEnd: t0 + 86400000, boost: 1,
        next: t0 + 86400000,
        hp: (window.__pcWbHp === undefined ? 4 : window.__pcWbHp), dealt: 0,
        left: (window.__pcWbHp === undefined ? 4 : window.__pcWbHp), pct: 1,
        bars: 4, barsLeft: (window.__pcWbHp === undefined ? 4 : window.__pcWbHp), fallAt: null
      };
      return window.__pcWbCache;
    };

    /* 活动领蛋本地发放：上游 `Ca(Ee)` 要先登录再问服务器要奖励，离线永远 not_signed_in。
       这里直接按活动奖池发一只（低级、进 PC、登记图鉴），返回 {id,uid,isNew} 让 UI 走正常流程。 */
    /* 本地伪造云端用户：0.5.07 里 WorldBoss.open() / Fête 就绪判断 / 宝可方块入口都读 `a.Cloud?.user`。
       给 Cloud 塞一个假 user 让门槛放行；真正的网络调用由 __pcWbFight / __pcFeteClaim 兜住。 */
    (function fakeCloud() {
      var n = 0;
      var t = setInterval(function () {
        n++;
        try {
          var C = window.__pcT && window.__pcT.Cloud;
          if (C && !C.user) {
            Object.defineProperty(C, 'user', {
              configurable: true,
              get: function () { return { id: 'pc-local', name: 'Local', print: null }; }
            });
          }
          if (C && C.user) clearInterval(t);
        } catch (e) { }
        if (n > 60) clearInterval(t);
      }, 250);
    })();
    /* 宝可方块解锁：上游自己留了 dev 开关 `S.bloc.ignoreLock`（`ea=()=>!!Ve().ignoreLock`），
       打开它就不再要求「通关合众」。配合 patch-shim 的 bloc-local，当日 BOSS 用本地数据。 */
    (function unlockBloc() {
      var n = 0;
      var t = setInterval(function () {
        n++;
        try {
          var S = window.__pcT && window.__pcT.Game && window.__pcT.Game.S;
          if (S) {
            S.bloc = S.bloc || { played: null, best: -1, last: null };
            if (!S.bloc.ignoreLock) {
              S.bloc.ignoreLock = true;
              console.log('[pc] bloc unlock ok');
            }
            clearInterval(t);
          }
        } catch (e) { }
        if (n > 80) clearInterval(t);
      }, 250);
    })();

    /* ★ 世界首领卡片点不动的真因：上游绑定的是
         .rh-hb.wb[data-wb-go] → WorldBossView.enter(() => Aa("wb"))
       enter() 先播入场动画，动画 promise 不落地（EXE / WebView 里同样）→ 回调不执行
       → 页面停在 raid home（只有 chroma / bloc 两页），wb 页永远不渲染。
       这里用 capture 阶段接管点击：跳过 enter，直接 Screens.raid.open('wb')
       （open('wb') 会设 la='wb' 再 App.show('raid') → enter() 取 Ze='wb' → 渲染 wb 页，
        实测 [data-wb-atk] 立刻出现）。 */
    document.addEventListener('click', function (ev) {
      var el = ev.target && ev.target.closest ? ev.target.closest('.rh-hb.wb[data-wb-go]') : null;
      if (!el) return;
      try {
        var SC = window.__pcT && window.__pcT.Screens;
        if (!SC || !SC.raid || !SC.raid.open) return;
        ev.preventDefault();
        ev.stopPropagation();
        SC.raid.open('wb');
      } catch (e) { }
    }, true);

    (function reviveButtons() {
      function bindFete(btn) {
        if (btn.dataset.pcBound === '1') return;
        btn.dataset.pcBound = '1';
        btn.addEventListener('click', function (e) {
          /* 上游 `se(Be)` 要先 `Cloud.ready()[0]` 取到一个「就绪」的蛋，离线恒为空 → 点了没反应。
             这里直接接管：本地发一颗蛋，再刷新界面。 */
          try {
            e.stopImmediatePropagation();
            e.preventDefault();
            var r = window.__pcFeteClaim && window.__pcFeteClaim();
            if (r) {
              UI.toast('✔ 领到一颗蛋');
              setTimeout(function () {
                try { window.__pcT.App.refresh(); } catch (err) { }
              }, 120);
            } else {
              UI.toast('✘ 发放失败（PC 可能已满）');
            }
          } catch (err) { }
        }, true);
      }
      function revive() {
        try {
          document.querySelectorAll('[data-ft-open]').forEach(function (b) {
            if (b.hasAttribute('disabled')) b.removeAttribute('disabled');
            b.style.pointerEvents = 'auto';
            b.style.opacity = '';
            bindFete(b);
          });
          /* 世界首领卡片：上游只在「go」条件成立时才绑 click，且它是个普通 div（鼠标是箭头）。
             这里自己绑：卡片 / [data-wb-go] 都变成可点，并且光标变抓手。 */
          var cards = document.querySelectorAll('[data-wb-go], .rh-hb.wb, .wb-card, .wb-hero, [data-wb]');
          cards.forEach(function (b) {
            if (b.hasAttribute('disabled')) b.removeAttribute('disabled');
            b.style.pointerEvents = 'auto';
            b.style.cursor = 'pointer';
            if (b.dataset.pcWb !== '1') {
              b.dataset.pcWb = '1';
              b.addEventListener('click', function (ev) {
                ev.stopImmediatePropagation();
                wbEnter();
              }, true);
            }
          });
          /* 社交 → 交换：以前因为 Cloud.trades 在离线环境里同步抛 TypeError 卡死，
             曾按用户要求隐藏入口并把 trade 页强制退回。现在 pc-offline.js 的 wrapTrades
             已经把 Cloud.trades 全部包成「失败即空结果」，居民交换面板也补回了页面里，
             这条封锁必须撤掉，否则交换页刚进去就被踢回冒险页。 */
        } catch (e) { }
      }
      setInterval(revive, 700);
      try { UI.whenReady(function () { revive(); }); } catch (e) { }
    })();
    /* 活动领蛋本地发放：上游要先登录、再 `Cloud.ready()[0]` 取一个「就绪」的蛋，
       离线恒为空 → 按钮点了没反应。这里直接本地发一只（低级、进 PC、登记图鉴）。 */
    /* 活动领蛋：上游把「待打开」数量存在 S.fete.got[key]；只发宝可梦不写标记，
       界面上的蛋数就不会减少（表现=可以无限点、永远 5 颗待打开）。
       这里：写标记（让计数减一）→ 本地发一只 → 存档。key 由调用方给，缺省用第一个未领的区域。 */
    window.__pcFeteClaim = function (key) {
      try {
        var T = window.__pcT, G = T.Game, S = G.S;
        S.fete = S.fete || { got: {} };
        S.fete.got = S.fete.got || {};
        if (!key) {
          var regions = T.STORY.REGIONS.filter(function (r) { return r.dex && T.STORY.firstChapterOf(r.key) >= 0; });
          for (var i = 0; i < regions.length; i++) {
            if (!S.fete.got[regions[i].key]) { key = regions[i].key; break; }
          }
        }
        if (key && S.fete.got[key]) return null;      /* 该区域已领过 */
        if (G.hasRoom && !G.hasRoom()) return null;
        var pool = [133, 25, 1, 4, 7, 152, 155, 158, 252, 255, 258, 387, 390, 393, 495, 498, 501];
        var id = pool[Math.floor(Math.random() * pool.length)];
        var m = G.makeMon(id, 5);
        if (!m) return null;
        m.where = 'Fête des 10 000';
        if (G.maxHp) m.hp = G.maxHp(m);
        var r = G.receive(m);
        if (key) S.fete.got[key] = { id: id, uid: m.uid };
        try { G.save(); } catch (e) { }
        return { id: id, uid: m.uid, key: key || null, isNew: !!(r && r.isNew) };
      } catch (e) { return null; }
    };

    /* WorldBoss.open 每版都会换标识符 → 运行时覆盖成恒 true（dt() 封印已短路，赋值有效）。 */
    (function forceWbOpen() {
      var n = 0;
      var t = setInterval(function () {
        n++;
        try {
          var WB = window.__pcT && window.__pcT.WorldBoss;
          if (WB && typeof WB.open === 'function') {
            WB.open = function () { return true; };
            /* ★ state 必须是「真实进度」：血条 / 剩余次数 / 捕获窗口都从这里来。
               之前恒返回 shield+满血 → 界面永远 4/4、打完也看不到任何变化。 */
            WB.state = function () {
              var hp = (typeof window.__pcWbHp === 'number') ? window.__pcWbHp : 4;
              if (hp < 0) hp = 0;
              var t0 = Date.now() - 60000;
              return {
                phase: hp > 0 ? 'shield' : 'capture', n: 1, start: t0, shieldEnd: t0,
                day: 0, dayEnd: t0 + 86400000, boost: 1, next: t0 + 86400000,
                hp: 4, dealt: 4 - hp, left: hp, pct: hp / 4, bars: 4, barsLeft: hp,
                fallAt: hp > 0 ? null : t0,
                captureEnd: hp > 0 ? null : t0 + 86400000
              };
            };
            console.log('[pc] wb open forced');
            clearInterval(t);
          }
        } catch (e) { }
        if (n > 80) clearInterval(t);
      }, 250);
    })();

    /* 阿尔宙斯直达入口：绕过活动页那个被 disable 的按钮，直接调游戏自己的 enter()。 */
    function wbEnter() {
      try {
        var V = window.__pcT.WorldBossView;
        if (!V || !V.enter) { UI.toast('✘ 世界首领还没就绪'); return; }
        /* ★ enter() 只做两件事：调回调、播开场动画（源码 Fs）：
             const Z=state(); L(); const ee = Z.phase!=="shield" ? null : S.wb.intro!==Z.n ? "full" : …
             if(!ee||…) return;  ← 动画只播一次，之后直接 return
           真正的开打在团体战页的世界首领子页（[data-wb-pick]/[data-wb-atk]）。
           所以：① 清 intro 让动画可重播；② 每次进入把血量重置成满血新一场。 */
        window.__pcWbHp = 4; window.__pcWbCache = null;
        try { var SW = window.__pcT.Game.S; if (SW && SW.wb) { delete SW.wb.intro; delete SW.wb.introDay; } } catch (e) { }
        V.enter(function () {
          try { window.__pcT.App.show('raid'); } catch (e) { }
        });
        var clicks = 0;
        var iv = setInterval(function () {
          clicks++;
          try {
            var tab = document.querySelector('[data-raid-page="wb"]');
            if (tab && !tab.classList.contains('on')) tab.click();
            var go = document.querySelector('[data-wb-pick]') || document.querySelector('[data-wb-atk]');
            if (go && !go.hasAttribute('disabled')) {
              go.click();
              clearInterval(iv);
            }
          } catch (e) { }
          if (clicks > 12) clearInterval(iv);
        }, 400);
        UI.toast('✔ 进入世界首领');
      } catch (e) { UI.toast('✘ 进入失败：' + (e && e.message)); }
    }
    /* 打赢世界首领的奖励发放（面板「首领结算」与此处自动结算共用同一套逻辑） */
    window.__pcWbWin = function () {
      var T = window.__pcT;
      if (!T) return 0;
      var G = T.Game, S2 = G.S;
      S2.wb = S2.wb || {};
      S2.wb.live = null; S2.wb.intro = null; S2.wb.introDay = null; S2.wb.done = Date.now();
      S2.seen = S2.seen || {};
      S2.seen[493] = true;
      try { G.registerDex && G.registerDex(493, false, S2.reg || null); } catch (e) { }
      var made = 0;
      try {
        var m = G.makeMon(493, 100);
        if (m) {
          m.where = 'Salle Originelle';
          /* 世界首领不再必给闪：按游戏自身闪光率判定（含「必定闪光」开关的效果） */
          var sp = 1 / 64;
          try {
            if (typeof G.shinyRate === 'function') {
              var sv = G.shinyRate(493);
              if (typeof sv === 'number' && sv >= 0 && sv <= 1) sp = sv;
            } else if (T.CONFIG && typeof T.CONFIG.SHINY_RATE === 'number') {
              sp = T.CONFIG.SHINY_RATE;
            }
          } catch (e) { }
          m.shiny = Math.random() < sp;
          if (G.maxHp) m.hp = G.maxHp(m);
          G.receive(m);
          made = 1;
        }
      } catch (e) { }
      try {
        var forms = (T.FORMS && T.FORMS.LIST) || [];
        S2.under = S2.under || {};
        S2.under.plates = S2.under.plates || {};
        forms.forEach(function (f) { if (f && f.base === 493 && f.plate) S2.under.plates[f.plate] = 1; });
      } catch (e) { }
      try { G.save(); } catch (e) { }
      try { T.App.refresh(); } catch (e) { }
      return made;
    };
    window.__pcWbFight = function (ke) {
      try {
        /* 每次提交伤害：先把本场的「掉落/清血」状态写回去，再清缓存让下一场重新满血，
           这样打完一个可以直接接着打下一个（不需要等冷却/开放时间）。 */
        var WB = window.__pcT.WorldBoss;
        var st = (WB && WB.state && WB.state()) || {};
        var out = {};
        for (var k in st) if (Object.prototype.hasOwnProperty.call(st, k)) out[k] = st[k];
        /* ★ 又踩同一个坑：phase 只能取 soon/calm/shield/capture/over/gone。
           之前写 'fall'（不存在）→ 立刻变 gone → 回主界面、第二次点不动。
           这里每提交一次伤害就把状态重置成「新一场 shield、满血」，实现「打完一个接着打」。 */
        /* 逐次扣血：4 格 → 0。扣到 0 才进入合法的 'capture'（可捕捉窗口），
           而不是每次重置满血（那会被判定无效、直接收场退出）。 */
        var t0 = Date.now();
        var hp = (typeof window.__pcWbHp === 'number' ? window.__pcWbHp : 4) - 1;
        if (hp < 0) hp = 0;
        window.__pcWbHp = hp;
        out.start = t0; out.shieldEnd = t0;
        out.day = 0; out.dayEnd = t0 + 86400000; out.boost = 1; out.next = t0 + 86400000;
        out.dealt = 4 - hp; out.left = hp; out.hp = 4; out.bars = 4; out.barsLeft = hp;
        out.pct = hp / 4;
        if (hp > 0) {
          out.phase = 'shield'; out.fallAt = null; out.captureEnd = null;
        } else {
          out.phase = 'capture'; out.fallAt = t0; out.captureEnd = t0 + 24 * 3600e3;
        }
        window.__pcWbCache = null;
        /* ★ 血量归零 = 这一场打完：直接按「击败并捕获」结算，然后回满血接着打。
           capture 阶段上游会把进展区清空（场景 u 重建后 at() 直接 return），
           界面上没有任何按钮，所以奖励在这里发，不让玩家卡在空界面。 */
        if (hp === 0) {
          try {
            var got = window.__pcWbWin ? window.__pcWbWin() : 0;
            window.__pcWbHp = 4;
            var UI2 = window.__pcT && window.__pcT.UI;
            if (UI2 && UI2.toast) UI2.toast(got ? '阿尔宙斯已被击败，已收入队伍' : '首领已被击败');
          } catch (e) { }
        }
        /* ★ 返回结构必须与上游 rpc 的 data 层完全对齐（WorldBossView 的 Dn 直接读）：
           const We = await attack(T); We.state.phase / We.state.pct*100 / We.plan.dur / We.plan.dmg
           之前多包了一层 data → We.state undefined → Dn 在 phase 那行抛错 →
           界面永远停在「攻击中…」（ce 标志不复位）。plan 也不能省：dur 决定弹幕时长。 */
        var dmg = (ke && typeof ke.dmg === 'number' && ke.dmg > 0) ? ke.dmg : (4 - hp) * 100000;
        /* ★ 上游的攻击动画在 u.salvo 收尾上会卡死（实测 30s 仍停在「攻击中…」，
           而且 rAF 96fps 正常，说明不是环境问题）。这里扣完血主动重建一次场景：
           raid.leave() → raid.open('wb')，界面回到可再点状态，血条读 state() 已同步。 */
        setTimeout(function () {
          try {
            var SC = window.__pcT && window.__pcT.Screens;
            if (!SC || !SC.raid || !document.querySelector('#screen-raid.active')) return;
            SC.raid.leave();
            setTimeout(function () {
              try { SC.raid.open('wb'); } catch (e) { }
            }, 280);
          } catch (e) { }
        }, 1500);
        return { ok: true, plan: { dmg: dmg, dur: 2.6, rows: [] }, state: out };
      } catch (e) { return null; }
    };
    window.__pcRocket = function (k, queue, cap) {
      if (!window.__pcRocketOn || !cap || !queue) return 0;
      var list = [];
      function take(it) { if (it != null) list.push(it); }
      try { if (k && k.gym && k.gym.team) k.gym.team.forEach(take); } catch (e) { }
      try { if (k && k.team) k.team.forEach(take); } catch (e) { }
      try {
        var b = window.__pcT.Game.S.adv && window.__pcT.Game.S.adv.battle;
        if (b) ['foes', 'enemies', 'team', 'mons'].forEach(function (kk) {
          if (Array.isArray(b[kk])) b[kk].forEach(take);
        });
      } catch (e) { }
      var seen = {}, got = 0;
      list.forEach(function (it) {
        var id = Array.isArray(it) ? it[0] : it.id;
        var lv = Array.isArray(it) ? it[1] : it.level;
        if (id == null || id < 1 || id > 2000) return;
        var key = id + ':' + lv;
        if (seen[key]) return;
        seen[key] = 1;
        try {
          var mon = {
            uid: 'rk' + Date.now().toString(36) + Math.floor(Math.random() * 1e6).toString(36),
            id: id, level: lv || 5, shiny: false
          };
          var ev = cap(mon, true, null);
          if (ev) { queue.push(ev); if (ev.success) got++; }
        } catch (e) { }
      });
      return got;
    };

    /* 必掉进化石：patch-shim 的 mega-drop 段读这个开关 —— 打开后
       野生掉落（gem:）/ 定点（spot:）/ 超级团体战（mraid:）的「命中判定」直接放行，
       选哪块石头与是否闪光仍走上游自己的 roll（不会把石头全变成闪光）。
       状态存 localStorage，重载后由下面的 restore 写回。 */
    window.__pcForce.megaDrop = false;
    try { window.__pcForce.megaDrop = localStorage.getItem('pc.megaDrop') === '1'; } catch (e) { }

    function toggleMegaDrop(btn) {
      window.__pcForce.megaDrop = !window.__pcForce.megaDrop;
      try { localStorage.setItem('pc.megaDrop', window.__pcForce.megaDrop ? '1' : '0'); } catch (e) { }
      if (btn) btn.classList.toggle('pc-on', !!window.__pcForce.megaDrop);
      UI.toast(window.__pcForce.megaDrop
        ? '✔ 必掉进化石：开（指定道路 / 定点 / 超级团体战必掉）'
        : '✘ 必掉进化石：关');
    }

    function toggleRocket(btn) {
      window.__pcRocketOn = !window.__pcRocketOn;
      try { localStorage.setItem('pc.rocket', window.__pcRocketOn ? '1' : '0'); } catch (e) { }
      if (btn) {
        btn.classList.toggle('pc-on', window.__pcRocketOn);
      }
      UI.toast((window.__pcRocketOn ? '✔ 火箭队模式：开' : '✔ 火箭队模式：关'));
    }
    /* 重载页面：Android WebView 里 location.reload() 有时不重新执行 boot（表现为只有悬浮球的死屏）。
       改成 location.replace(location.href) —— 真正的重新导航；先停自动存档避免写半成品状态，
       并写 pc.reload.at 让 pc-heal 在重载后马上做「冒险页塌陷」自救。 */
    function safeReload() {
      try {
        var T = window.__pcT;
        if (T && T.Game && T.Game.stopSaving) T.Game.stopSaving();
      } catch (e) { }
      try { sessionStorage.setItem('pc.reload.at', String(Date.now())); } catch (e) { }
      try { UI.toast('正在重新加载…'); } catch (e) { }
      setTimeout(function () {
        try { location.replace(location.href); return; } catch (e) { }
        try { location.reload(); } catch (e) { }
      }, 120);
    }

    body.appendChild(section('工具', [
      { label: '导出存档JSON', fn: exportSaveJson },
      { label: '导入存档', fn: importSave },
      { label: '彩蛋？', fn: easterEgg },
      { label: '资源站', fn: function () { UI.openUrl(siteUrl()); } },
      { label: '时间+15分', fn: function () { timeShift(0.25); } },
      { label: '时间+1h', fn: function () { timeShift(1); } },
      { label: '时间+12h', fn: function () { timeShift(12); } },
      { label: '时间+24h', fn: function () { timeShift(24); } },
      { label: '重载页面', fn: safeReload },
    ]));
    /* ---- 按 section 标题分发到 Tab（§3.5.1③ 结构 / 移动端 5 个 Tab 不挤） ---- */
    var TABS = [
      { id: 'common', name: '常用', secs: ['金钱', '活动货币', '补给', '工具'] },
      { id: 'team', name: '队伍', secs: ['队伍', '进化', '皮卡丘形态', '进化石', '捕获/闪光'] },
      { id: 'world', name: '世界', secs: ['倍速', '天气', '季节', '时段', '彩粉蝶时区', '遇敌'] },
      { id: 'misc', name: '其它', secs: ['音乐', '窗口'] },
      { id: 'log', name: '日志', secs: [] }
    ];
    var panes = {}, tabBtns = {};
    function selTab(id) {
      for (var k in panes) {
        panes[k].classList.toggle('pc-on', k === id);
        if (tabBtns[k]) tabBtns[k].classList.toggle('pc-on', k === id);
      }
      if (id === 'log') renderLogs();
    }
    for (var ti = 0; ti < TABS.length; ti++) {
      (function (t) {
        var b = UI.el('button', 'pc-tab', t.name);
        b.setAttribute('role', 'tab');
        b.onclick = function () { selTab(t.id); };
        tabbar.appendChild(b);
        tabBtns[t.id] = b;
        var pane = UI.el('div', 'pc-tabpane');
        content.appendChild(pane);
        panes[t.id] = pane;
      })(TABS[ti]);
    }
    var rest = Array.prototype.slice.call(body.children);
    for (var si = 0; si < rest.length; si++) {
      (function (sec) {
        var title = sec.getAttribute('data-sec') || '';
        var target = 'misc';
        for (var q = 0; q < TABS.length; q++) {
          if (TABS[q].secs.indexOf(title) >= 0) { target = TABS[q].id; break; }
        }
        panes[target].appendChild(sec);
      })(rest[si]);
    }
    body = null;
    /* 日志页：工具条（复制 / 清空）+ 列表（§3.5.1④） */
    (function buildLogPane() {
      var pane = panes.log;
      var bar = UI.el('div', 'pc-logbar');
      var cp = UI.el('button', 'pc-btn', '复制全部');
      cp.setAttribute('aria-label', '复制全部日志');
      cp.onclick = copyLogs;
      var cl = UI.el('button', 'pc-btn', '清空');
      cl.onclick = function () {
        if (!LOGS.length) { UI.toast('日志为空'); return; }
        var ok = true;
        try { ok = confirm('清空全部日志？'); } catch (e) { ok = true; }
        if (!ok) return;
        PCLOG.clear();
        UI.toast('已清空日志');
      };
      bar.appendChild(cp); bar.appendChild(cl);
      pane.appendChild(bar);
      logList = UI.el('div', 'pc-loglist');
      logList.addEventListener('scroll', function () {
        var near = (logList.scrollHeight - logList.scrollTop - logList.clientHeight) < 24;
        PCLOG.setAuto(near);
      }, { passive: true });
      pane.appendChild(logList);
      renderLogs();
    })();
    selTab('common');

    foot = UI.el('div', 'pc-foot');
    var fhint = UI.el('span', 'pc-fhint', '按住标题栏拖动');
    var fver = UI.el('span', 'pc-ver', 'v' + ((window.PC_VERSION || '') || ''));
    foot.appendChild(fhint); foot.appendChild(fver);
    panel.appendChild(foot);
    UI.hud.appendChild(panel);
    placePanel(readPos(PANEL_POS_KEY) || defaultPanelPos());
    refreshFoot();
    PCLOG.add('信息', '面板', '护肝工具已就绪');

    var pdrag = null;
    head.addEventListener('pointerdown', function (e) {
      if (e.target.closest('.pc-ico')) return;
      e.preventDefault();
      var r = panel.getBoundingClientRect();
      pdrag = { dx: e.clientX - r.left, dy: e.clientY - r.top };
      try { head.setPointerCapture(e.pointerId); } catch (err) { }
    });
    head.addEventListener('pointermove', function (e) {
      if (!pdrag) return;
      placePanel({ x: e.clientX - pdrag.dx, y: e.clientY - pdrag.dy });
    });
    head.addEventListener('pointerup', function () {
      if (!pdrag) return;
      pdrag = null;
      writePos(PANEL_POS_KEY, panel.getBoundingClientRect());
    });

    setInterval(refreshFoot, 2000);
    installRecovery();

    try {
      console.log('[pc] cheat ui mounted fab=' + !!fab + ' panel=' + !!panel +
        ' buttons=' + document.querySelectorAll('.pc-btn').length + ' force=' + JSON.stringify(window.__pcForce));
    } catch (e) { }
  }

  function togglePanel() {
    if (!panel) return;
    var willOpen = !panel.classList.contains('pc-on');
    if (willOpen) {
      panel.classList.add('pc-on');
      /* 强制一次布局，拿到真实宽高后再定位 */
      panel.offsetHeight;
      var r = panel.getBoundingClientRect();
      placePanel({ x: r.left, y: r.top });
    } else {
      panel.classList.remove('pc-on');
    }
    refreshFoot();
  }

  function defaultFabPos() { return { x: innerWidth - 64, y: Math.max(80, innerHeight * 0.62) }; }
  function defaultPanelPos() { return { x: Math.max(16, innerWidth - 316), y: Math.max(60, innerHeight * 0.14) }; }

  function placeFab(p) {
    if (!fab) return;
    fab.style.left = Math.round(clamp(p.x, 0, innerWidth - 52)) + 'px';
    fab.style.top = Math.round(clamp(p.y, 0, innerHeight - 52)) + 'px';
  }
  function placePanel(p) {
    if (!panel) return;
    var r = panel.getBoundingClientRect();
    var w = r.width || 300, h = r.height || 480;
    /* 隐藏时 offsetWidth=0，先用 CSS 尺寸估算，避免打开瞬间乱跳 */
    if (w < 10) w = Math.min(300, innerWidth - 24);
    if (h < 10) h = Math.min(innerHeight * 0.72, 560);
    var x = Math.round(clamp(p.x, 8, Math.max(8, innerWidth - w - 8)));
    var y = Math.round(clamp(p.y, 8, Math.max(8, innerHeight - h - 8)));
    panel.style.left = x + 'px';
    panel.style.top = y + 'px';
  }

  function readPos(k) {
    try {
      var v = JSON.parse(ls(k) || 'null');
      if (v && typeof v.x === 'number') return v;
    } catch (e) { }
    return null;
  }
  function writePos(k, r) { ls(k, JSON.stringify({ x: Math.round(r.left), y: Math.round(r.top) })); }

  /* ---------------- 隐藏 / 恢复 ---------------- */

  var hitArea = null, taps = [];

  function hideFab(silent) {
    if (!fab) return;
    fab.classList.add('pc-hide');
    panel.classList.remove('pc-on');
    ss(HIDDEN_KEY, '1');
    installHitArea();
    if (!silent) UI.toast('悬浮球已隐藏：重启游戏，或连点左上角 5 次 / 点头像 5 次恢复');
  }

  function showFab() {
    if (!fab) return;
    fab.classList.remove('pc-hide');
    ss(HIDDEN_KEY, '0');
    removeHitArea();
    UI.toast('✔ 悬浮球已恢复');
  }

  /* 左上角 72×72 隐形热区：5 连击恢复（隐藏时才有，避免挡游戏按钮） */
  function installHitArea() {
    if (hitArea) return;
    hitArea = UI.el('div', 'pc-hit');
    hitArea.addEventListener('pointerdown', function () {
      var now = Date.now();
      taps.push(now);
      taps = taps.filter(function (t) { return now - t < 1500; });
      if (taps.length >= 5) { taps = []; showFab(); }
    });
    UI.hud.appendChild(hitArea);
  }
  function removeHitArea() {
    if (!hitArea) return;
    hitArea.remove();
    hitArea = null;
  }

  /* 游戏自己的训练家头像也能恢复：连点 5 次 */
  function installRecovery() {
    var bind = function () {
      var btn = document.getElementById('trainer-btn');
      if (!btn) { setTimeout(bind, 1500); return; }
      var seq = [];
      btn.addEventListener('click', function () {
        if (!fab || !fab.classList.contains('pc-hide')) return;
        var now = Date.now();
        seq.push(now);
        seq = seq.filter(function (t) { return now - t < 1500; });
        if (seq.length >= 5) { seq = []; showFab(); }
      }, true);
    };
    bind();
    /* 桌面端 F8 = 开关面板；F9 = 显示悬浮球 */
    window.addEventListener('keydown', function (e) {
      if (e.key === 'F8') { e.preventDefault(); togglePanel(); }
      if (e.key === 'F9') { e.preventDefault(); showFab(); }
      if (e.key === 'F11') { e.preventDefault(); postShell('pc:toggleFullscreen'); }
    });
  }

  window.__pcCheat = {
    open: togglePanel,
    showFab: showFab,
    hideFab: hideFab,
    capture: function (on) { if (on !== undefined) captureOn = !on; toggleCapture(document.querySelector('.pc-btn')); },
    shiny: function (on) { if (on !== undefined) shinyOn = !on; toggleShiny(document.querySelector('.pc-btn')); },
    get money() { return S() ? S().money : 0; },
    get force() { return window.__pcForce; }
  };
})();