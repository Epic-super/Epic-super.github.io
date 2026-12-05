/* ===========================================================
   桌宠信号总线 · src/pet-signal.js
   —— 把站点的真实事件翻成小鲸鲸能懂的信号，让她「真的在看你在干什么」。

   设计原则：
   1. **零侵入**：只做 document 级事件委托，不改今天/待办/打卡/题库任何业务代码，
      不依赖它们内部实现，业务重写也不会把它带崩（最坏是信号失灵，桌宠退回待机）。
   2. **可退化**：桌宠没开/没加载时只往队列里记一条，不报错、不发请求。
   3. **可用**：想手动触发就调 window.WB_PET_SIGNAL('checkin')，方便以后接更多事件。

   当前接线（改动业务代码时请同步核对这几条选择器）：
   · 打卡        → [onclick*="dualPunch"]          （双线台「打卡」按钮）
   · 待办勾完    → [data-act="check"]              （今日待办左侧勾选框）
   · 进题库      → a[href*="zk-ky"]                （双线作战台入口）
   · 专注任务    → #focusBtn                       （首页焦点任务）
   =========================================================== */
(function () {
  'use strict';
  if (window.WB_PET_SIGNAL) return;   /* 幂等 */

  var QUEUE_MAX = 20;

  function fire(name) {
    if (!name) return;
    var q = window.__wbPetQueue || (window.__wbPetQueue = []);
    q.push({ n: name, t: Date.now() });
    if (q.length > QUEUE_MAX) q.shift();
    // 优先走通用分发（多角色时，所有声明了该信号的角色都会响应）
    if (typeof window.WB_MASCOT_SIGNAL === 'function') {
      try { window.WB_MASCOT_SIGNAL(name); return; } catch (e) {}
    }
    var api = window.XiaoJingjing;
    if (api && typeof api.signal === 'function') {
      try { api.signal(name); } catch (e) {}
    }
  }

  /* 对外 API */
  window.WB_PET_SIGNAL = fire;

  /* 选择器 → 信号名。命中就近的祖先也算（点到了子元素也能识别）。 */
  var RULES = [
    { sel: '[onclick*="dualPunch"]', name: 'checkin' },
    { sel: '[data-act="check"]',     name: 'todo-done' },
    { sel: 'a[href*="zk-ky"]',       name: 'quiz-open' },
    { sel: '#focusBtn',              name: 'focus-start' }
  ];

  document.addEventListener('click', function (e) {
    var t = e.target;
    if (!t || !t.closest) return;
    for (var i = 0; i < RULES.length; i++) {
      if (t.closest(RULES[i].sel)) { fire(RULES[i].name); return; }   /* 一次点击只发一条 */
    }
  }, true);   /* capture：赶在业务自己的 handler 之前，避免被 preventDefault 影响 */

  /* 键盘触发（Enter/空格激活按钮）也认 */
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    var t = e.target;
    if (!t || !t.closest) return;
    for (var i = 0; i < RULES.length; i++) {
      if (t.closest(RULES[i].sel)) { fire(RULES[i].name); return; }
    }
  }, true);
})();
