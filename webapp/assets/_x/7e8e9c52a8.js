/*
 * pc-gate.js —— WebView 版本闸门 + 启动失败可见诊断（ES5，必须能在老 WebView 上跑）
 *
 * 背景：主包 app.*.js 用了 ?. / ?? / ||= / Array.prototype.at，
 * 需要 Android System WebView（Chrome）≥ 92 才能解析。
 * 低于该版本时主包会抛 SyntaxError，整段不执行 → 界面还在但按钮点不动 / 黑屏，
 * 而且 <script onerror> 不会触发（解析错误不触发 onerror），玩家只能看到死屏。
 *
 * 这个文件只做两件事：
 *   1) 版本过低 → 顶部常驻横幅，明确写出当前版本与更新方法；
 *   2) 10 秒后主脚本仍未就绪 → 显示 UA 与原因，便于用户反馈。
 * 不允许使用 ?. / ?? / ||= / 箭头函数，否则它自己也会解析失败。
 */
(function () {
  if (window.__pcGate) return;

  var UA = '';
  try { UA = navigator.userAgent || ''; } catch (e) { }
  var m = /Chrome\/(\d+)/.exec(UA);
  var major = m ? parseInt(m[1], 10) : 0;
  window.__pcGate = { chrome: major, ua: UA };

  var MIN = 92;
  var shown = {};

  function paint(id, title, lines) {
    if (shown[id]) return;
    shown[id] = 1;
    try {
      var d = document.createElement('div');
      d.id = 'pc-gate-' + id;
      d.setAttribute('style', [
        /* 移到顶部：底部横幅会正好压住游戏的底部菜单栏，且它 pointer-events:auto，
           在慢机型上一旦误报就直接把整条菜单栏的点击吃掉（用户反馈的「底栏点不动」）。 */
        'position:fixed', 'left:8px', 'right:8px', 'top:calc(8px + env(safe-area-inset-top))', 'z-index:2147483647',
        'background:#151a26', 'color:#f2f5fb', 'border:1px solid #ffcb05',
        'border-radius:12px', 'padding:12px 14px',
        'font:600 13px/1.55 system-ui,-apple-system,Segoe UI,Roboto,sans-serif',
        'box-shadow:0 14px 34px rgba(0,0,0,.65)', 'pointer-events:none'
      ].join(';'));

      var h = document.createElement('div');
      h.setAttribute('style', 'font-weight:800;color:#ffcb05;margin-bottom:6px;font-size:14px');
      h.textContent = title;
      d.appendChild(h);

      for (var i = 0; i < lines.length; i++) {
        var p = document.createElement('div');
        p.setAttribute('style', 'margin-top:4px;word-break:break-all;color:#c8d2e2;font-weight:500');
        p.textContent = lines[i];
        d.appendChild(p);
      }

      var b = document.createElement('button');
      b.textContent = '知道了';
      b.setAttribute('style', [
        'margin-top:10px', 'pointer-events:auto', 'width:100%', 'border:0', 'border-radius:9px', 'padding:9px',
        'font:700 13px system-ui,sans-serif', 'cursor:pointer',
        'background:linear-gradient(90deg,#ffcb05,#f0a022)', 'color:#1b1608'
      ].join(';'));
      b.onclick = function () { try { d.parentNode.removeChild(d); } catch (e) { } };
      d.appendChild(b);

      (document.body || document.documentElement).appendChild(d);
    } catch (e) { }
  }

  function checkVersion() {
    if (major && major < MIN) {
      paint('old', '系统 WebView 版本过低（Chrome ' + major + '）', [
        '本游戏需要 Chrome ' + MIN + ' 以上，低于此版本会出现画面空白、按钮点不动。',
        '请到应用商店更新「Android System WebView」或「Chrome」，然后重新打开本应用。'
      ]);
    }
  }

  /* 主脚本是否就绪的看门狗：window.__pcT 由注入链最后一步写入。
     只在「真的什么都没有」时才报警：慢机型上主包要很久才解析完，
     光看 __pcT 会误报，误报横幅又会挡住底部菜单栏 → 反而制造 bug。 */
  function trulyBlank() {
    try {
      if (window.__pcT) return false;
      if (document.querySelector('.screen.active')) return false;
      var t = (document.body && document.body.innerText) || '';
      if (t.replace(/\s/g, '').length > 0) return false;
      return true;
    } catch (e) { return false; }
  }
  function watchdog() {
    if (!trulyBlank()) return;
    paint('boot', '游戏脚本没有启动', [
      'WebView: Chrome ' + (major || '未知'),
      '原因通常是 WebView 版本太旧，或安装包里的脚本没能加载。',
      'UA: ' + String(UA).slice(0, 140)
    ]);
    /* 一旦游戏起来了就把误报横幅撤掉（每 2 秒看一次，最多看 60 秒） */
    var n = 0;
    var timer = setInterval(function () {
      n++;
      if (window.__pcT || n > 30) {
        clearInterval(timer);
        if (window.__pcT) {
          var d = document.getElementById('pc-gate-boot');
          if (d && d.parentNode) d.parentNode.removeChild(d);
        }
      }
    }, 2000);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', checkVersion);
  } else {
    checkVersion();
  }
  setTimeout(watchdog, 10000);
})();
