/*
 * pc-welcome.js —— 启动引导（每次运行弹一次，两键 + 5s 自动收）
 * 文案与域名一律不写明文：由 obf-str.cjs 生成的字节数组在运行时 XOR 还原，
 * 解包后直接搜域名片段或文案都搜不到。
 */
(function () {
  var UI = window.__pcUI;
  if (!UI || window.__pcWelcome) return;

  function decode(arr) {
    var n = arr.length, out = [];
    for (var i = 0; i < n; i++) out.push(arr[i] ^ (((i * 31) + 0x5a) & 0xff));
    var s = '';
    for (var j = 0; j < out.length; j++) s += String.fromCharCode(out[j]);
    try {
      return decodeURIComponent(escape(s));
    } catch (e) {
      return s;
    }
  }

  window.__pcObf = { decode: decode };

  var TITLE = decode([10, 22, 243, 210, 149, 148, 96, 80, 58, 81, 119, 9, 117, 10, 182, 148, 174, 214, 38, 65, 82, 92, 227, 170, 202]);
  var TEXT = decode([188,229,52,80,112,78,243,137,237,150,25,39,41,121,189,73,173,194,17,231,188,156,99,14,46,14,236,119,1,70,20,186,182,191,241,4,83,89,113,246,186,231,148,50,50,34,80,135,204,249,208,99,31,64,1,134,175,169,212,198,113,1,80,29,142,143,176,195,47,93,90,68,247,190,198,138,3,30,40,83,176,193,234,204,111,15,83,12,190,160,166,196,202,120,24,65,18,172,188,177,204,5,92,125,77,248,167,225,20,244,203,229,134,102,68,164,230,7]);
  var GO = decode([178,206,43,95,107,89]);
  var LATER = decode([191,252,43,94,65,88]);
  var URL_ = decode([50, 13, 236, 199, 165, 207, 59, 28, 40, 8, 247, 129, 162, 130, 96]);

  function shown() {
    try { return sessionStorage.getItem('pc.welcome') === '1'; } catch (e) { return false; }
  }
  function markShown() {
    try { sessionStorage.setItem('pc.welcome', '1'); } catch (e) { }
  }

  UI.whenReady(function () {
    if (shown()) return;
    setTimeout(function () {
      if (shown()) return;
      markShown();
      UI.banner({
        title: TITLE,
        text: TEXT,
        ms: 5000,
        buttons: [
          { label: GO, primary: true, onClick: function () { UI.openUrl(URL_); } },
          { label: LATER, onClick: function () { } }
        ]
      });
    }, 2600);
  });

  window.__pcWelcome = { show: function () { markShown(); } };
})();