/* ===========================================================
   桌宠压力计 · src/pet-mood.js
   —— 把工作台的真实状态算成一个「压力值 0–100」，喂给桌宠决定摆什么姿势。

   数据源：window.WBState.state（src/state.js 的单一真相源）
     · todos[].due / done      → 逾期数、今日截止数、在办数
     · set.kyDate / zkDate     → 距考试天数（临近加分）
   输出：WB_MASCOT_SIGNAL('pressure', {score, band})
        压力分档与姿势表在角色 manifest 的 pressureBands 里，改姿势不用改这里。

   另外提供 WB_PET_TASK('low'|'mid'|'high')：当前任务难度 → 单张姿势
   （难度目前由调用方判定，比如题库按科目/题型；没有调用时桌宠不受影响）

   设计约束：
   1. 零侵入：只读 WBState，不写、不触发业务逻辑；
   2. 只报变化：分数没变就不发信号，避免每次点击都重启桌宠的工作轮换；
   3. 可退化：WBState 还没就绪、或桌宠没开时静默不报错。
   =========================================================== */
(function () {
  'use strict';
  if (window.WB_PET_PRESSURE) return;   /* 幂等 */

  var last = null;

  function todayStr(d) {
    d = d || new Date();
    var m = d.getMonth() + 1, day = d.getDate();
    return d.getFullYear() + '-' + (m < 10 ? '0' : '') + m + '-' + (day < 10 ? '0' : '') + day;
  }

  function compute() {
    var S = window.WBState && window.WBState.state;
    var out = { score: 0, band: 'low', overdue: 0, dueToday: 0, open: 0, daysToExam: null };
    if (!S) return out;

    var todos = Array.isArray(S.todos) ? S.todos : [];
    var t = todayStr();

    todos.forEach(function (x) {
      if (!x || x.done) return;
      out.open++;
      if (!x.due) return;
      if (x.due < t) out.overdue++;
      else if (x.due === t) out.dueToday++;
    });

    var exam = (S.set && (S.set.kyDate || S.set.zkDate)) || null;
    if (exam) {
      var diff = (new Date(exam + 'T00:00:00') - new Date(t + 'T00:00:00')) / 86400000;
      out.daysToExam = Math.max(0, Math.round(diff));
    }

    /* 权重是「体感」：逾期最扎心，今日截止次之，在办多只是铺得开 */
    var score = out.overdue * 20 + out.dueToday * 12 + Math.max(0, out.open - 3) * 3;
    if (out.daysToExam != null && out.daysToExam <= 30) score += 10;
    out.score = Math.max(0, Math.min(100, Math.round(score)));
    out.band = out.score <= 20 ? 'low' : out.score <= 50 ? 'mid' : out.score <= 75 ? 'high' : 'critical';
    return out;
  }

  function push(force) {
    var r = compute();
    window.__wbPressure = r;                       /* 桌宠懒加载后自行取用 */
    if (last == null || force || last.score !== r.score) {
      last = r;
      if (typeof window.WB_MASCOT_SIGNAL === 'function') {
        try { window.WB_MASCOT_SIGNAL('pressure', { score: r.score, band: r.band }); } catch (e) {}
      }
    }
    return r;
  }

  window.WB_PET_PRESSURE = push;                   /* 手动重算：WB_PET_PRESSURE(true) */
  window.WB_PET_TASK = function (difficulty) {
    if (typeof window.WB_MASCOT_SIGNAL === 'function') {
      try { window.WB_MASCOT_SIGNAL('task', { difficulty: difficulty }); } catch (e) {}
    }
  };

  /* 时机：首次（等 state 就绪）、切回前台、每分钟、以及每次操作后（业务先写 state 再延迟读） */
  if (window.addEventListener) {
    window.addEventListener('load', function () { setTimeout(function () { push(true); }, 1200); });
    window.addEventListener('storage', function () { push(true); });
  }
  document.addEventListener('visibilitychange', function () { if (!document.hidden) push(true); });
  document.addEventListener('click', function () { setTimeout(push, 400); }, true);
  setInterval(push, 60000);
})();
