/* 读档前修复无效字段；显式手动修档可深度清理。
 * 游戏开始后不定时改档、不切屏、不重载，运行异常交给日志。
 */
(function () {
  if (window.__pcHeal) return;
  var UI = window.__pcUI;

  function log(m) { try { console.log('[pc] heal ' + m); } catch (e) { } }

  /* ---------------- 存档键发现（绝不硬编码键名） ---------------- */
  function looksLikeSave(o) {
    if (!o || typeof o !== 'object' || Array.isArray(o)) return false;
    return ('lastTick' in o) || ('mons' in o) || ('dex' in o) || ('money' in o);
  }

  function findKey() {
    if (UI && typeof UI.saveKey === 'function') {
      var k0 = null;
      try { k0 = UI.saveKey(); } catch (e) { }
      if (k0) return k0;
    }
    var keys = [], i;
    try {
      for (i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (k) keys.push(k);
      }
    } catch (e) { return null; }
    /* 名字像存档的优先 */
    keys.sort(function (a, b) {
      var ra = /save|pokecatch/i.test(a) ? 0 : 1;
      var rb = /save|pokecatch/i.test(b) ? 0 : 1;
      return ra - rb;
    });
    for (i = 0; i < keys.length; i++) {
      try {
        var raw = localStorage.getItem(keys[i]);
        if (!raw || raw.charAt(0) !== '{') continue;
        if (looksLikeSave(JSON.parse(raw))) return keys[i];
      } catch (e) { }
    }
    return null;
  }

  /* ---------------- 清洗 ---------------- */
  function isNum(v) { return typeof v === 'number' && isFinite(v); }
  function isObj(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }

  /* deep=true 仅供显式手动修档；自动路径保留有效的进行中状态。 */
  function sanitize(S, deep) {
    if (!isObj(S)) return -1;
    var n = 0;

    if (!isNum(S.money)) { S.money = 0; n++; }
    S.money = Math.max(0, Math.floor(S.money || 0));
    if (!isObj(S.stats)) { S.stats = {}; n++; }
    ['playMs', 'awayMs', 'caught', 'wins'].forEach(function (k) {
      var v = +S.stats[k];
      if (!isFinite(v) || v < 0) { S.stats[k] = 0; n++; }
    });
    if (!isNum(S.lastTick)) { S.lastTick = Date.now(); n++; }

    /* ★ 交换（社交）残留：离线版社交不可用，用户点进交换会卡死，而且这个状态会写进存档，
       重启也出不来。这里在读档时一次性清干净（这是「重启也不行」的根因）。 */
    ['tradeOut', 'tradeIn', 'trade', 'market'].forEach(function (k) {
      if (S[k] != null) { delete S[k]; n++; }
    });
    if (isObj(S.adv) && S.adv.screen === 'trade') { delete S.adv.screen; n++; }

    /* 个体 */
    if (!Array.isArray(S.mons)) { S.mons = []; n++; }
    var m0 = S.mons.length;
    S.mons = S.mons.filter(function (m) { return isObj(m) && isNum(m.id) && m.id > 0; });
    n += m0 - S.mons.length;
    S.mons.forEach(function (m) {
      ['level', 'xp', 'hp'].forEach(function (f) {
        if (m[f] != null && !isNum(m[f])) { delete m[f]; n++; }
      });
      if (isNum(m.level)) m.level = Math.max(1, Math.min(100, Math.round(m.level)));
      if (!m.uid) { m.uid = 'heal' + Math.random().toString(36).slice(2, 10); n++; }
    });

    /* 队伍：必须指向存在的个体、不能重复 */
    var uids = {}, dup = {};
    S.mons.forEach(function (m) { if (m.uid) uids[m.uid] = 1; });
    if (!Array.isArray(S.team)) { S.team = []; n++; }
    var t0 = S.team.length;
    S.team = S.team.filter(function (u) {
      if (!uids[u] || dup[u]) return false;
      dup[u] = 1;
      return true;
    });
    n += t0 - S.team.length;

    /* 培育屋 */
    var pen = S.pension;
    if (isObj(pen)) {
      if (!Array.isArray(pen.mons)) { pen.mons = []; n++; }
      pen.mons = pen.mons.filter(function (e) { return isObj(e) && isObj(e.mon) && isNum(e.mon.id); });
      if (!Array.isArray(pen.eggs)) { pen.eggs = []; n++; }
      var e0 = pen.eggs.length;
      pen.eggs = pen.eggs.filter(function (e) { return isObj(e) && e.uid && isNum(e.id) && e.id > 0; });
      n += e0 - pen.eggs.length;
      pen.eggs.forEach(function (e) {
        if (!isNum(e.laidAt)) e.laidAt = Date.now();
        if (!isNum(e.hatchAt)) e.hatchAt = e.laidAt + 3600e3;
      });
    }

    /* 各类字典 */
    ['dex', 'seen', 'seenShiny', 'items', 'buffs'].forEach(function (k) {
      if (!isObj(S[k])) {
        if (S[k] !== undefined) n++;
        S[k] = {};
      }
    });

    /* 冒险状态：自动加载只清理结构不合法的字段。 */
    var adv = S.adv;
    if (!isObj(adv)) {
      if (adv !== undefined) { S.adv = {}; n++; }
    } else {
      ['zone', 'battle', 'pending', 'event', 'tower'].forEach(function (k) {
        var v = adv[k];
        if (v == null) return;
        if (deep || !isObj(v)) { adv[k] = null; n++; }
      });
      if (Array.isArray(adv.nodes)) {
        if (adv.nodes.length && !(isNum(adv.node) && adv.node >= 0 && adv.node < adv.nodes.length)) { adv.node = 0; n++; }
      } else if (adv.nodes !== undefined) {
        adv.nodes = [];
        adv.node = 0;
        n++;
      }
      if (Array.isArray(adv.badges)) {
        var b0 = adv.badges.length;
        adv.badges = adv.badges.filter(function (b) { return typeof b === 'string' && b; });
        n += b0 - adv.badges.length;
      } else if (adv.badges !== undefined) {
        adv.badges = [];
        n++;
      }
    }

    /* ★ 0x58 / 卡死的真根因：
       buildChapter（`Wt(m)`）第一行是 `const ze = g.CHAPTERS[m]`，随后 `ze.steps.filter(...)`。
       `adv.chapter` 为 null/非法时，任何一次 ensure()（渲染、离线结算、孵蛋、孵蛋 UI）就抛
       "Cannot read properties of undefined (reading 'steps')"。

       ⚠ 但不能见 null 就补：**新档 / 选初始宝可梦阶段 chapter 为空是正常状态**，
       强行补 0 并清空 nodes 会和游戏自己的开局流程打架（表现：选完初始宝可梦又弹回加载页）。
       所以只在「确实坏掉」时动手：已玩过（有宝可梦或已解锁章节）+ 初始宝可梦已领 + nodes 为空。 */
    var A = S.adv;
    if (isObj(A)) {
      var mons = Array.isArray(S.mons) ? S.mons : [];
      var played = mons.length > 0 || (isNum(A.unlocked) && A.unlocked > 0);
      var starterDone = isObj(A.gifts) && !!A.gifts['starter'];
      var nodes = Array.isArray(A.nodes) ? A.nodes : null;
      if (played && starterDone && (nodes == null || nodes.length === 0) &&
          !(isNum(A.chapter) && A.chapter >= 0)) {
        A.chapter = isNum(A.unlocked) && A.unlocked > 0 ? A.unlocked : 0;
        A.nodes = [];
        A.node = 0;
        n++;
      }
      if (!isObj(A.gifts)) { A.gifts = {}; n++; }
      if (!isObj(A.kept)) { A.kept = {}; n++; }
      if (!Array.isArray(A.nodes)) { A.nodes = []; A.node = 0; n++; }
      /* 旧档卡在「选御三家」：用户实机只有删 %LOCALAPPDATA%\PokeCatch（WebView2 profile，
         含 localStorage 存档）才能重开。常见残留：starter 已领却还有 pending.gift.starter，
         或 0 只宝可梦却残留 battle/zone/event，导致开局节点不建。只在确认是开局阶段时清理；
         合法的「还没选 starter」pending 保留。 */
      if (isObj(A.pending) && A.pending.type === 'gift' && isObj(A.pending.gift)
          && isObj(A.gifts) && A.gifts[A.pending.gift.key]) {
        A.pending = null;
        n++;
      }
      if (!starterDone && mons.length === 0) {
        var pendStarter = isObj(A.pending) && A.pending.type === 'gift'
          && isObj(A.pending.gift) && A.pending.gift.key === 'starter';
        if (A.pending && !pendStarter) { A.pending = null; n++; }
        if (A.battle) { A.battle = null; n++; }
        if (A.zone) { A.zone = null; n++; }
        if (A.event) { A.event = null; n++; }
        var hasStarterNode = Array.isArray(A.nodes) && A.nodes.some(function (nd) {
          return isObj(nd) && nd.type === 'gift' && isObj(nd.gift) && nd.gift.key === 'starter';
        });
        if (!hasStarterNode && !pendStarter) {
          A.chapter = 0;
          A.nodes = [];
          A.node = 0;
          n++;
        }
      }
      if (!isObj(A.capture)) { A.capture = { on: true, target: 'new', shiny: true }; n++; }
    }
    return n;
  }

  var KEY = null, PRE = 0;
  try {
    KEY = findKey();
    if (KEY) {
      var raw0 = localStorage.getItem(KEY);
      if (raw0) {
        var o = JSON.parse(raw0);
        PRE = sanitize(o, false);
        if (PRE > 0) localStorage.setItem(KEY, JSON.stringify(o));
        log('pre-boot key=' + KEY + ' fixed=' + PRE);
      }
    } else {
      log('pre-boot: 找不到存档键（新装/无存档，跳过）');
    }
  } catch (e) {
    log('pre-boot 失败: ' + (e && e.message));
  }

  window.__pcHeal = { key: KEY, preBoot: PRE, lastFixed: PRE, sanitize: sanitize, findKey: findKey };

  /* ---------------- C1b. ensure 防崩（chapter 非法时绝不让它 throw） ----------------
     `Adventure.ensure()` 内部会 `buildChapter(adv.chapter)`，chapter 是 null/非法时直接
     `Cannot read properties of undefined (reading 'steps')`。这个异常会打断调用它的整段流程
     （冒险页 tick、离线结算、开局流程……），表现就是「界面停住、点什么都没反应」。
     这里包一层：chapter 不是合法整数就直接返回 adv，不做重建。上游所有正常路径都是先
     `setChapter()` 再 `ensure()`，所以不会影响正常逻辑。 */
  (function ensureGuard() {
    UI.whenReady(function (T) {
      try {
        var A = T && T.Adventure;
        if (!A || typeof A.ensure !== 'function' || A.__pcEnsureGuarded) return;
        var orig = A.ensure;
        A.ensure = function () {
          try {
            var S = T.Game && T.Game.S;
            var adv = S && S.adv;
            /* ★ 只在「adv 存在但 chapter 非法」时短路。
               绝不能拦「adv 不存在」——上游 ensure 的第一句就是
               `p.S.adv || (p.S.adv = M(), buildChapter(0))`，它会**创建** adv 并返回。
               我们要是在这里返回 undefined，地下通道的沙盒
               （`s.sandbox(fresh, () => { const xn = Va.ensure(); Object.assign(xn,{...}) })`）
               就会 `Object.assign(undefined,…)` 抛「Cannot convert undefined or null to object」，
               表现就是点「出发」后一直停在「准备中…」（v6925 的真 bug）。 */
            if (adv && (!Number.isInteger(adv.chapter) || adv.chapter < 0)) return adv;
          } catch (e) { }
          return orig.apply(this, arguments);
        };
        A.__pcEnsureGuarded = true;
        log('ensure guard 已装上');
      } catch (e) { }
    });
  })();

  // 初次三选一：只在原生交互已就绪、始终无人操作时走原生选择和确认。
  (function firstStarterFallback() {
    var chooser, since = 0, interacted = false, attempted = false;
    function check() {
      var T = window.__pcT;
      var S = T && T.Game && T.Game.S;
      if (S && ((S.mons || []).length || (S.adv && S.adv.gifts && S.adv.gifts.starter))) return;
      var p = S && S.adv && S.adv.pending;
      var box = p && p.type === 'gift' && p.gift && p.gift.key === 'starter'
        ? document.querySelector('.lk-choice:not(.lk-fete)') : null;
      if (box !== chooser) {
        chooser = box;
        since = 0;
        interacted = attempted = false;
        if (box) box.addEventListener('click', function (ev) {
          if (ev.isTrusted && ev.target.closest('.lk-slot')) interacted = true;
        }, true);
      }
      if (box && !attempted && !interacted) {
        var slot = box.querySelector('.lk-slot.pick');
        var confirm = box.querySelector('.lk-go');
        if (!slot || !confirm || !confirm.disabled || document.hidden) since = 0;
        else if (!since) since = performance.now();
        else if (performance.now() - since >= 12000) {
          attempted = true;
          slot.click();
          if (confirm.isConnected && !confirm.disabled) confirm.click();
        }
      }
      setTimeout(check, 500);
    }
    document.addEventListener('visibilitychange', function () { since = 0; });
    check();
  })();
})();
