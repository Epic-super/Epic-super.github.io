/* 桌宠状态机（2026-11-08）—— 参考 VPet 的设计，纯 JS 重写，不引入 C#。
 *
 * 解决的问题：作战台三个桌宠（蕾娜 / Amadeus / ATRI）现在只会「换表情 × 说话」，
 * 没有「活着」的感觉 —— VPet 那套饥饿/心情/体力/学习状态机正是缺的那块。
 *
 * 设计要点（为什么不是照抄 VPet）：
 *   1. **状态与作战台数据联动** —— VPet 是通用桌宠，这里的「学习」维度直接读 localStorage：
 *      打卡 streak、题库作答数、待办逾期、备考倒计时。做题/打卡 → 桌宠学习值上涨；
 *      待办逾期 → 心情下降。这是作战台独有的、别的开源桌宠没有的。
 *   2. **离线也衰减** —— 用时间戳算，关掉网页 8 小时回来，它真的会饿。
 *   3. **不打表情架** —— 只在「状态触发」时改一次表情（饿了/困了），
 *      不抢 pet-core 的 faceapi 摄像头表情；状态条是独立 DOM。
 *
 * 用法：
 *   PetStatus.init({ widget: '#petWidget', img: '#petWidget img', bubble: '#petBubble' });
 *   PetStatus.feed(); PetStatus.play(); PetStatus.rest();
 *   PetStatus.get();            // {full, mood, energy, study, ...}
 */
(function () {
  'use strict';

  var KEY = 'wb_pet_status_v1';
  var TICK_MS = 60 * 1000;          // 每分钟结算一次
  var HOUR = 3600 * 1000;

  // 衰减速率（每小时）
  var RATE = {
    full: -4,      // 25 小时饿空
    mood: -2.5,    // 40 小时心情见底
    energy: -3     // 白天消耗；夜间反向恢复（见 tick）
  };
  var MAX = 100;

  var S = null;         // 状态
  var opts = {};
  var timer = null;
  var lastMood = '';    // 上次触发的情绪（防重复说话）
  var lastAnnounce = 0;

  function now() { return Date.now(); }
  function clamp(v) { return Math.max(0, Math.min(MAX, v)); }

  /* ---------- 默认状态 ---------- */
  function fresh() {
    return {
      full: 80, mood: 75, energy: 85, study: 30,
      ts: now(),
      born: now(),
      fedCount: 0, playCount: 0, restCount: 0,
      lastStudySig: '',        // 上次读取的作战台学习指纹（变化才加分）
      lastMoodTrigger: ''
    };
  }

  function load() {
    try {
      var raw = localStorage.getItem(KEY);
      if (!raw) return fresh();
      var o = JSON.parse(raw);
      var d = fresh();
      for (var k in d) { if (o[k] === undefined) o[k] = d[k]; }
      return o;
    } catch (e) { return fresh(); }
  }

  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { }
  }

  /* ---------- 衰减结算（按真实经过时间） ---------- */
  function settle() {
    var t = now();
    var hours = Math.max(0, (t - (S.ts || t)) / HOUR);
    if (hours <= 0) { S.ts = t; return {}; }

    // 分昼夜：夜间（0-6 点）体力恢复、心情略微回升
    var hr = new Date().getHours();
    var nightFactor = (hr >= 0 && hr < 6) ? 1 : 0;

    var before = { full: S.full, mood: S.mood, energy: S.energy };
    S.full = clamp(S.full + RATE.full * hours);
    S.mood = clamp(S.mood + RATE.mood * hours * (nightFactor ? 0.4 : 1));
    S.energy = clamp(S.energy + (nightFactor ? 8 : RATE.energy) * hours);
    // 学习不随时间衰减（本来就没学，不需要再扣），但会随「久未打卡」缓慢下滑
    S.ts = t;
    return { before: before, hours: hours };
  }

  /* ---------- 作战台联动：读 localStorage 里的学习数据 ---------- */
  function readWorkbench() {
    function ls(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } }
    var streak = ls('wb_hub_streak') || {};
    var quiz = ls('wb_quiz_progress_v1') || {};
    var hub = ls('wb_hub_data') || {};

    var quizTried = 0;
    Object.keys(quiz).forEach(function (k) { quizTried += (quiz[k].tried || 0); });

    var todos = hub.todos || [];
    var overdue = todos.filter(function (t) {
      if (!t.due || t.done) return false;
      return String(t.due) < new Date().toISOString().slice(0, 10);
    }).length;

    return {
      streakDays: Number(streak.n) || 0,
      streakLast: streak.last || '',
      quizTried: quizTried,
      todos: todos.length,
      overdue: overdue,
      sig: (streak.n || 0) + '|' + (streak.last || '') + '|' + quizTried
    };
  }

  /* 学习指纹变化 → 说明今天真做了事，桌宠给正反馈 */
  function syncWorkbench() {
    var wb = readWorkbench();
    var sig = wb.sig;
    if (S.lastStudySig && S.lastStudySig !== sig) {
      // 打卡天数 +1 或做题数增加
      var oldParts = S.lastStudySig.split('|');
      var oldQuiz = Number(oldParts[2]) || 0;
      var gain = 0;
      if (wb.quizTried > oldQuiz) gain += Math.min(30, (wb.quizTried - oldQuiz) * 2);
      if (wb.streakDays > (Number(oldParts[0]) || 0)) gain += 15;
      if (gain > 0) {
        S.study = clamp(S.study + gain);
        S.mood = clamp(S.mood + Math.min(10, gain * 0.4));
        say('有进步，我看到了。', 'happy');
      }
    }
    S.lastStudySig = sig;
    // 待办逾期扣心情（每次最多扣 6，避免一次扣光）
    if (wb.overdue > 0) S.mood = clamp(S.mood - Math.min(6, wb.overdue));
    return wb;
  }

  /* ---------- 情绪判定：最低的那一项决定表现 ---------- */
  function dominantMood(wb) {
    wb = wb || readWorkbench();
    if (S.full < 22) return { m: 'sad', t: '肚子有点饿了…能给我点吃的吗' };
    if (S.energy < 18) return { m: 'fearful', t: '好困……眼皮在打架了' };
    if (S.study < 15 && wb.streakDays === 0) return { m: 'angry', t: '今天还没打卡哦，我盯着你呢' };
    if (S.mood < 28) return { m: 'sad', t: '有点寂寞……陪我说说话吧' };
    if (wb.overdue >= 3) return { m: 'disgusted', t: '待办逾期 ' + wb.overdue + ' 条了，先处理掉？' };
    if (S.full > 70 && S.mood > 70 && S.energy > 60) return { m: 'happy', t: '' };
    return { m: 'neutral', t: '' };
  }

  /* ---------- 表现层 ---------- */
  function el(sel) { try { return document.querySelector(sel); } catch (e) { return null; } }

  function say(text, mood) {
    var b = el(opts.bubble || '#petBubble');
    if (b && text) {
      b.textContent = text;
      b.hidden = false;
      clearTimeout(say._t);
      say._t = setTimeout(function () { b.hidden = true; }, 5200);
    }
    if (mood) setFace(mood);
  }

  /* 只在状态触发时换表情；不抢 faceapi 摄像头表情 */
  function setFace(mood) {
    var camOn = false;
    var camBtn = el('#petCamBtn');
    if (camBtn && /关闭|停止/.test(camBtn.textContent || '')) camOn = true;
    if (camOn) return;                         // 摄像头表情优先
    var img = el(opts.img || '#petWidget img');
    if (!img) return;
    var base = img.src.slice(0, img.src.lastIndexOf('/') + 1);
    var map = {
      neutral: 'lena-neutral.png', happy: 'lena-happy.png', sad: 'lena-sad.png',
      angry: 'lena-angry.png', surprised: 'lena-surprised.png',
      fearful: 'lena-fearful.png', disgusted: 'lena-disgusted.png'
    };
    if (map[mood]) img.src = base + map[mood];
  }

  function renderBars() {
    var box = el('#petStatusBars');
    if (!box) return;
    var rows = [
      ['饱食', S.full, '#f0b429'],
      ['心情', S.mood, '#4ecdc4'],
      ['体力', S.energy, '#5b8cff'],
      ['学习', S.study, '#3ecf8e']
    ];
    box.innerHTML = rows.map(function (r) {
      return '<div class="ps-row"><span class="ps-l">' + r[0] + '</span>' +
        '<span class="ps-t"><i style="width:' + Math.round(r[1]) + '%;background:' + r[2] + '"></i></span>' +
        '<span class="ps-v">' + Math.round(r[1]) + '</span></div>';
    }).join('');
  }

  function injectBars() {
    var w = el(opts.widget || '#petWidget');
    if (!w || document.getElementById('petStatusBars')) return;
    var box = document.createElement('div');
    box.id = 'petStatusBars';
    box.className = 'pet-status-bars';
    // 插在立绘之后、气泡之前（如果有气泡就插在它前面）
    var bub = w.querySelector('.pet-bubble');
    if (bub && bub.parentNode === w) w.insertBefore(box, bub);
    else w.appendChild(box);
  }

  function injectActions() {
    var acts = el('.pet-actions');
    if (!acts || document.getElementById('petFeedBtn')) return;
    var mk = function (id, label, title) {
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'pet-btn'; b.id = id;
      b.textContent = label; b.title = title || label;
      return b;
    };
    var feed = mk('petFeedBtn', '🍚', '喂点东西');
    var rest = mk('petRestBtn', '💤', '让它休息');
    feed.onclick = function () { api.feed(); };
    rest.onclick = function () { api.rest(); };
    acts.appendChild(feed);
    acts.appendChild(rest);
  }

  /* ---------- 主循环 ---------- */
  function tick(force) {
    var info = settle();
    var wb = syncWorkbench();
    var m = dominantMood(wb);
    renderBars();

    // 状态触发时说话（同一情绪 10 分钟内不重复）
    if (m.t && m.m !== S.lastMoodTrigger && (force || now() - lastAnnounce > 10 * 60 * 1000)) {
      say(m.t, m.m);
      S.lastMoodTrigger = m.m;
      lastAnnounce = now();
    } else if (!m.t) {
      S.lastMoodTrigger = '';
    } else if (m.m !== lastMood) {
      setFace(m.m);
    }
    lastMood = m.m;
    save();
  }

  /* ---------- 对外 API ---------- */
  var api = {
    init: function (o) {
      opts = o || {};
      S = load();
      settle();
      injectBars();
      injectActions();
      renderBars();
      if (timer) clearInterval(timer);
      timer = setInterval(function () { tick(false); }, TICK_MS);
      // 页面隐藏太久回来时立刻结算一次（离线衰减）
      document.addEventListener('visibilitychange', function () {
        if (!document.hidden) tick(true);
      });
      return api;
    },
    get: function () {
      return {
        full: Math.round(S.full), mood: Math.round(S.mood),
        energy: Math.round(S.energy), study: Math.round(S.study),
        streak: readWorkbench().streakDays,
        mood_label: dominantMood().m
      };
    },
    feed: function () { settle(); S.full = clamp(S.full + 25); S.mood = clamp(S.mood + 4); S.fedCount++; say('谢谢！好吃～', 'happy'); renderBars(); save(); return api.get(); },
    play: function () { settle(); S.mood = clamp(S.mood + 8); S.energy = clamp(S.energy - 3); S.playCount++; say('陪你玩一会儿！', 'happy'); renderBars(); save(); return api.get(); },
    rest: function () { settle(); S.energy = clamp(S.energy + 30); S.mood = clamp(S.mood + 2); S.restCount++; say('那我休息一下…', 'neutral'); renderBars(); save(); return api.get(); },
    learn: function (n) { settle(); S.study = clamp(S.study + (Number(n) || 5)); S.mood = clamp(S.mood + 2); renderBars(); save(); return api.get(); },
    tick: function () { tick(true); return api.get(); },
    reset: function () { S = fresh(); save(); renderBars(); return api.get(); }
  };
  window.PetStatus = api;
})();
