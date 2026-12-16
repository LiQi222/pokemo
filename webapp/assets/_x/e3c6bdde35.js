/*
 * pc-bgm.js —— 内置 BGM（自研芯片音乐引擎，不依赖任何音频文件）
 *
 * 背景：上游 0.4.82 里 `t.Music` / `t.Sfx` 都是空壳（`play(){}` / Proxy no-op），游戏本身没有声音。
 * 这里用 WebAudio 直接合成 3 首循环曲：adventure（冒险/主界面）、battle（对战/塔/团体战）、cave（地下通道）。
 * 以后官方出了真音乐，只要 `T.Music.current` 非空，本引擎自动让位（不再出声）。
 */
(function () {
  if (window.__pcBGM) return;
  var UI = window.__pcUI;
  if (!UI) return;

  var ctx = null, master = null, noiseBuf = null, notes = 0;
  var step = 0, nextTime = 0, timer = null, pollTimer = null, manualUntil = 0;
  var cfg = { on: true, vol: 0.55, track: 'adventure' };

  function mtof(n) { return 440 * Math.pow(2, (n - 69) / 12); }

  /* 4 小节 × 16 个十六分音符；数字 = 相对主音的半音数，null = 留白 */
  var TRACKS = {
    adventure: {
      bpm: 132, key: 60, wave: 'square', bassWave: 'triangle',
      prog: [[0, 4, 7], [9, 12, 16], [5, 9, 12], [7, 11, 14]],
      mel: [
        [12, null, 7, null, 9, 7, 4, null, 5, null, 4, 2, 0, null, null, null],
        [9, null, 12, null, 14, 12, 9, null, 7, null, 9, 11, 12, null, null, null],
        [7, null, 4, null, 7, 9, 11, null, 12, null, 11, 9, 7, null, null, null],
        [4, null, 5, null, 7, 9, 7, 5, 4, null, 2, 0, 2, null, null, null]
      ],
      gain: { lead: 0.2, arp: 0.08, bass: 0.17, hat: 0.035, kick: 0.16 }
    },
    battle: {
      bpm: 154, key: 57, wave: 'square', bassWave: 'sawtooth',
      prog: [[0, 3, 7], [8, 12, 15], [10, 14, 17], [7, 10, 14]],
      mel: [
        [0, 0, 7, 0, 3, 0, 7, 10, 0, 0, 7, 0, 3, 7, 10, 12],
        [5, 5, 12, 5, 8, 5, 12, 15, 5, 5, 12, 5, 8, 12, 15, 17],
        [3, 3, 10, 3, 7, 3, 10, 14, 3, 3, 10, 3, 7, 10, 14, 15],
        [7, 7, 14, 7, 10, 7, 14, 17, 7, 7, 14, 7, 10, 14, 17, 19]
      ],
      gain: { lead: 0.17, arp: 0.09, bass: 0.2, hat: 0.045, kick: 0.2 }
    },
    cave: {
      bpm: 100, key: 50, wave: 'triangle', bassWave: 'sine',
      prog: [[0, 3, 7], [5, 8, 12], [8, 12, 15], [7, 10, 14]],
      mel: [
        [12, null, null, null, null, null, 10, null, null, null, 7, null, null, null, null, null],
        [15, null, null, null, null, null, 14, null, null, null, 12, null, null, null, null, null],
        [17, null, null, null, null, null, 15, null, null, null, 14, null, null, null, null, null],
        [12, null, null, null, null, null, 7, null, null, 10, null, null, null, null, null, null]
      ],
      gain: { lead: 0.13, arp: 0.05, bass: 0.15, hat: 0.02, kick: 0.1 }
    }
  };

  function ensureCtx() {
    if (ctx) return ctx;
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = cfg.on ? cfg.vol * 0.5 : 0;
    master.connect(ctx.destination);

    var len = Math.floor(ctx.sampleRate * 0.4);
    noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    var d = noiseBuf.getChannelData(0);
    for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    return ctx;
  }

  function tone(freq, t, dur, type, gain, cutoff) {
    var o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type || 'square';
    o.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    if (cutoff) {
      var f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.setValueAtTime(cutoff, t);
      o.connect(f); f.connect(g);
    } else {
      o.connect(g);
    }
    g.connect(master);
    o.start(t);
    o.stop(t + dur + 0.03);
  }

  function noise(t, dur, gain, freq) {
    var s = ctx.createBufferSource();
    s.buffer = noiseBuf;
    var f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = freq || 6000;
    f.Q.value = 0.9;
    var g = ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(master);
    s.start(t);
    s.stop(t + dur + 0.02);
  }

  function scheduleStep(s, t, bar, stepDur) {
    var tr = TRACKS[cfg.track];
    var chord = tr.prog[bar % tr.prog.length];
    var k = tr.key;
    var g = tr.gain;
    var pos = s % 16;
    notes++;

    /* 贝斯：1、3 拍根音，2、4 拍五度 */
    if (pos === 0 || pos === 8) tone(mtof(k + chord[0] - 12), t, stepDur * 3.2, tr.bassWave, g.bass, 900);
    if (pos === 4 || pos === 12) tone(mtof(k + chord[2] - 12), t, stepDur * 2.4, tr.bassWave, g.bass * 0.8, 900);

    /* 琶音：八分音符走和弦音 */
    if (pos % 2 === 0) {
      var arpNote = chord[(pos / 2) % chord.length] + 12;
      tone(mtof(k + arpNote), t, stepDur * 1.6, 'square', g.arp, 3200);
    }

    /* 主旋律 */
    var m = tr.mel[bar % tr.mel.length][pos];
    if (m !== null && m !== undefined) {
      tone(mtof(k + m + 12), t, stepDur * 5, tr.wave, g.lead, 4200);
    }

    /* 鼓：八分踩镲 + 2/4 拍军鼓 + 1/3 拍底鼓 */
    if (pos % 2 === 0) noise(t, stepDur * 0.9, g.hat, 7000);
    if (pos === 4 || pos === 12) noise(t, stepDur * 2.2, g.hat * 3, 2600);
    if (pos === 0 || pos === 8) tone(mtof(k - 24), t, stepDur * 2.4, 'sine', g.kick, 200);
  }

  function start() {
    if (!cfg.on) return;
    if (officialActive()) return;
    if (!ensureCtx()) return;
    if (ctx.state === 'suspended') ctx.resume();
    if (timer) { try { console.log('[pc] bgm already running ctx=' + ctx.state + ' notes=' + notes); } catch (e) { } return; }
    try { console.log('[pc] bgm start track=' + cfg.track + ' ctx=' + ctx.state + ' vol=' + cfg.vol); } catch (e) { }
    nextTime = ctx.currentTime + 0.08;
    step = 0;
    timer = setInterval(function () {
      if (!ctx || document.hidden) return;
      var tr = TRACKS[cfg.track];
      var stepDur = 60 / tr.bpm / 4;
      while (nextTime < ctx.currentTime + 0.22) {
        var bar = Math.floor(step / 16) % 4;
        try { scheduleStep(step, nextTime, bar, stepDur); } catch (e) { }
        step = (step + 1) % 64;
        nextTime += stepDur;
      }
    }, 25);
  }

  function stop() {
    if (timer) { clearInterval(timer); timer = null; }
  }

  function officialActive() {
    try {
      var M = window.__pcT && window.__pcT.Music;
      if (!M || !M.current) return false;
      /* 上游还是空壳时 current 恒为 null；真有歌在放就让位 */
      return !!M.current;
    } catch (e) { return false; }
  }

  function pick() {
    var T = window.__pcT;
    try {
      if (T && T.Adventure && T.Adventure.state && T.Adventure.state.battle) return 'battle';
      if (T && T.Adventure && T.Adventure.state && T.Adventure.state.tower) return 'battle';
      if (T && T.Adventure && T.Adventure.state && T.Adventure.state.raid) return 'battle';
    } catch (e) { }
    var act = document.querySelector('.screen.active');
    var id = act ? act.id : '';
    if (id === 'screen-underground') return 'cave';
    if (id === 'screen-tower' || id === 'screen-raid' || id === 'screen-casino') return 'battle';
    return 'adventure';
  }

  function apply(vol) {
    if (master) master.gain.setTargetAtTime(cfg.on ? vol * 0.5 : 0, ctx.currentTime, 0.05);
  }

  function setTrack(name, force) {
    if (!TRACKS[name]) name = 'adventure';
    if (!force && name === cfg.track) return;
    cfg.track = name;
    stop();
    start();
    try {
      console.log('[pc] bgm=' + name + ' ctx=' + (ctx ? ctx.state : 'none') + ' on=' + cfg.on);
    } catch (e) { }
    /* 切换曲目静默进行：不弹 toast（自动按屏幕切换时太吵） */
  }

  var api = {
    get on() { return cfg.on; },
    get track() { return cfg.track; },
    get volume() { return cfg.vol; },
    get ctxState() { return ctx ? ctx.state : 'none'; },
    get notes() { return notes; },
    start: start,
    stop: stop,
    toggle: function () {
      cfg.on = !cfg.on;
      if (!ensureCtx()) return;
      apply(cfg.vol);
      if (cfg.on) start(); else stop();
      UI.toast(cfg.on ? '♪ BGM 已开启' : '♪ BGM 已关闭');
    },
    volumeUp: function () {
      cfg.vol = cfg.vol >= 0.95 ? 0.25 : Math.min(1, cfg.vol + 0.15);
      apply(cfg.vol);
      UI.toast('♪ 音量 ' + Math.round(cfg.vol * 100) + '%');
    },
    next: function () {
      manualUntil = Date.now() + 30000;
      var order = ['adventure', 'battle', 'cave'];
      setTrack(order[(order.indexOf(cfg.track) + 1) % order.length], true);
    },
    setTrack: setTrack
  };
  window.__pcBGM = api;

  /* 首次触摸/按键后再建 AudioContext（安卓 WebView 要求用户手势） */
  function unlock() {
    var c = ensureCtx();
    if (!c) return;
    if (c.state === 'suspended') c.resume();
    if (cfg.on) start();
    window.removeEventListener('pointerdown', unlock, true);
    window.removeEventListener('keydown', unlock, true);
    window.removeEventListener('touchstart', unlock, true);
  }
  window.addEventListener('pointerdown', unlock, true);
  window.addEventListener('keydown', unlock, true);
  window.addEventListener('touchstart', unlock, true);

  document.addEventListener('visibilitychange', function () {
    if (!ctx) return;
    if (document.hidden) { try { ctx.suspend(); } catch (e) { } }
    else { try { ctx.resume(); } catch (e) { } }
  });

  UI.whenReady(function () {
    pollTimer = setInterval(function () {
      if (!cfg.on) return;
      if (officialActive()) { stop(); return; }
      var want = pick();
      if (Date.now() < manualUntil) return;
      if (want !== cfg.track) setTrack(want, true);
    }, 1500);
  });
})();