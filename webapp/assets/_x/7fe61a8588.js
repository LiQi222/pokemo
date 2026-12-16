/* 壳层标识与诊断。模拟、调度、存档提交、收益卡全部由原生 CatchUp 负责。 */
(function () {
  'use strict';
  if (window.__pcIdle) return;
  var KEY = 'pc.runtime-errors.v1';
  var MAX = 32;
  var entries = [], sink;
  var local = !!window.PC_BUILD && /[?&]offline=1(?:&|$)/.test(location.search);
  try {
    var saved = JSON.parse(localStorage.getItem(KEY) || '[]');
    if (Array.isArray(saved)) entries = saved.filter(function (row) {
      return row && typeof row.at === 'number' && typeof row.source === 'string' && typeof row.message === 'string';
    }).slice(-MAX);
  } catch (e) { }

  function print(row) {
    if (sink) sink.add('错误', row.source, row.message, row.at);
  }
  function error(source, reason, file) {
    var message;
    try {
      message = String(reason && (reason.stack || reason.message) || reason || '未知异常');
    } catch (e) { message = '无法读取异常'; }
    if (file) message += '\n' + file;
    // 不记录 URL 查询参数，也不序列化异常携带的存档对象。
    message = message.replace(/([a-z]+:\/\/[^?\s)]+)\?[^\s)]*/gi, '$1').slice(0, 1500);
    var at = Date.now(), last = entries[entries.length - 1];
    if (last && at - last.at < 5000 && last.source === source && last.message === message) return;
    var row = { at: at, source: source, message: message };
    entries.push(row);
    if (entries.length > MAX) entries.shift();
    try { localStorage.setItem(KEY, JSON.stringify(entries)); } catch (e) { }
    try { print(row); } catch (e) { }
  }
  window.__pcIdle = {
    local: local,
    error: error,
    attach: function (log) {
      if (sink === log) return;
      sink = log;
      entries.forEach(print);
    },
    clearErrors: function () {
      entries.length = 0;
      try { localStorage.removeItem(KEY); } catch (e) { }
    }
  };
  window.addEventListener('error', function (ev) {
    if (ev.target && ev.target !== window) return; // 不把可选图片 404 算成运行崩溃
    error('游戏脚本', ev.error || ev.message, ev.filename && (ev.filename + ':' + ev.lineno + ':' + ev.colno));
  });
  window.addEventListener('unhandledrejection', function (ev) {
    error('未处理的任务异常', ev.reason);
  });
})();
