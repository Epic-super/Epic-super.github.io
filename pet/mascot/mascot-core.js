/* ===========================================================
   桌宠通用引擎 · pet/mascot/mascot-core.js
   —— 一套引擎驱动任意数量角色。角色只提供 manifest（见 pets/*.js）：
        window.WB_MASCOTS = [...].concat([{ id, name, dir, sprites, lines, signals, ... }])

   加一只新角色 = ① 放一套立绘 ② 写 manifest ③ src/character-registry.js 的 CHARS 加一条
                 （卡片 id 用 navChar_<id> 或自定义，引擎两种都认）

   引擎负责（所有角色一致）：
   · 落位/拖动/位置记忆、开关记忆、默认常驻
   · 姿势决策：信号 > 节日 > 深夜 > 日常轮播 > 待机；静置 7 分钟打瞌睡
   · 点击反应、台词气泡、右击菜单（角色专属项 + 通用项）
   · 键盘可达（Tab + Enter/空格）、document 级事件委托（卡片会被注册表重建）
   · 减弱动效交给 CSS（mascot.css 的 media query）

   站点事件 → 姿势：src/pet-signal.js 调 window.WB_MASCOT_SIGNAL(name)
   =========================================================== */
(function () {
  'use strict';
  if (window.WB_MASCOT_API) return;   /* 幂等 */

  var IDLE_SLEEP_MS  = 7 * 60 * 1000;
  var DAILY_EVERY_MS = 150 * 1000;
  var DAILY_HOLD_MS  = 25 * 1000;
  var REACTION_HOLD  = 1900;

  var API = window.WB_MASCOT_API = {};
  var instances = [];

  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function pick(a) { return a[Math.floor(Math.random() * a.length)]; }
  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }

  /* ================= 单个角色实例 ================= */
  function create(m) {
    var KEY_OPEN = 'wb_' + m.id + '_open';
    var KEY_POS  = 'wb_' + m.id + '_pos';
    var NAV_IDS  = ['#nav' + cap(m.id), '#navChar_' + m.id];
    var WIDGET_ID = m.id + 'Widget';

    var st = { open: false, dragging: false, moved: 0, greeted: false, lastAt: 0,
               current: '', sleepTimer: 0, revertTimer: 0, dailyTimer: 0,
               working: false, workTimer: 0, workUntil: 0 };
    var root = null, img = null, bubbleEl = null, bubbleTimer = 0;

    /* ---------- DOM ---------- */
    function build() {
      if (root) return root;
      root = document.createElement('div');
      root.id = WIDGET_ID;
      root.className = 'mascot-widget';
      root.hidden = true;
      root.setAttribute('data-mascot', m.id);
      root.setAttribute('role', 'button');
      root.setAttribute('tabindex', '0');
      root.setAttribute('aria-label', (m.name || m.id) + ' · 桌宠（点击互动，右键菜单，可拖动）');
      if (m.size) root.style.setProperty('--mascot-size', m.size + 'px');
      if (m.style) root.setAttribute('style', (root.getAttribute('style') || '') + ';' + m.style);
      root.innerHTML =
        '<span class="mascot-bubble" hidden></span>' +
        '<img class="mascot-img" alt="" aria-hidden="true" draggable="false" decoding="async">';
      document.body.appendChild(root);
      img = root.querySelector('.mascot-img');
      bubbleEl = root.querySelector('.mascot-bubble');
      bindPointer();
      return root;
    }

    /* ---------- 姿势 ---------- */
    function url(key) { return m.dir + (m.sprites[key] || m.sprites.idle); }

    function inRange(now, f) {
      var cur = (now.getMonth() + 1) * 100 + now.getDate();
      return cur >= f.from[0] * 100 + f.from[1] && cur <= f.to[0] * 100 + f.to[1];
    }

    function restPose() {
      var now = new Date(), i;
      if (m.festivals) for (i = 0; i < m.festivals.length; i++) if (inRange(now, m.festivals[i])) return m.festivals[i].key;
      if (isNight()) return m.night.key;
      return 'idle';
    }

    /* 深夜判定抽出来，瞌睡姿势也要用（见 armSleep） */
    function isNight() {
      if (!m.night) return false;
      var h = new Date().getHours(), f = m.night.from, t = m.night.to;
      return f > t ? (h >= f || h < t) : (h >= f && h < t);
    }

    function setSprite(key, holdMs) {
      if (!img) return;
      clearTimeout(st.revertTimer);
      if (st.current !== key) { st.current = key; img.src = url(key); }
      if (holdMs) st.revertTimer = setTimeout(function () { setSprite(restPose()); }, holdMs);
    }

    function preload() {
      var eager = m.eager || ['idle'];
      var rest = Object.keys(m.sprites).filter(function (k) { return eager.indexOf(k) < 0; });
      (function next(i) {
        if (i >= rest.length) return;
        var im = new Image();
        im.onload = im.onerror = function () { setTimeout(function () { next(i + 1); }, 120); };
        im.src = url(rest[i]);
      })(0);
    }

    /* ---------- 气泡 ---------- */
    function hideBubble() {
      if (bubbleEl) bubbleEl.hidden = true;
      clearTimeout(bubbleTimer);
    }
    function say(pool, ms) {
      if (!bubbleEl || !pool || !pool.length) return;
      bubbleEl.textContent = pick(pool);
      bubbleEl.hidden = false;
      clearTimeout(bubbleTimer);
      bubbleTimer = setTimeout(hideBubble, ms || 3200);
    }

    /* ---------- 睡 / 醒 / 日常 ---------- */
    function armSleep() {
      clearTimeout(st.sleepTimer);
      if (!st.open) return;
      st.sleepTimer = setTimeout(function () {
        if (!st.open) return;
        /* 深夜趴电脑上睡（work-sleep），白天普通睡姿 —— manifest 用 sleepNight 指定 */
        setSprite(isNight() && m.sleepNight ? m.sleepNight : 'sleep');
        say(m.lines.sleep, 2600);
      }, IDLE_SLEEP_MS);
    }
    function armDaily() {
      clearTimeout(st.dailyTimer);
      if (!st.open || !m.daily || !m.daily.length) return;
      st.dailyTimer = setTimeout(function () {
        if (!st.open) return;
        if (st.working) { armDaily(); return; }   /* 工作中不插播日常动作 */
        var cur = st.current;
        if (cur === restPose() || cur === 'idle') {
          var k = pick(m.daily);
          setSprite(k, DAILY_HOLD_MS);
          say(m.lines[k], 3000);
        }
        armDaily();
      }, DAILY_EVERY_MS);
    }
    /* ---------- 工作中：按压力分档轮换姿势 ---------- */
    function bandFor(score) {
      var bands = m.pressureBands || [];
      for (var i = 0; i < bands.length; i++) if (score <= bands[i].max) return bands[i];
      return bands.length ? bands[bands.length - 1] : null;
    }

    function startWork(poses, everyMs, durationMs) {
      if (!poses || !poses.length) return;
      st.working = true;
      st.workUntil = Date.now() + (durationMs || 60000);
      st.workPoses = poses;
      clearInterval(st.workTimer);
      stepWork();
      st.workTimer = setInterval(stepWork, Math.max(4000, everyMs || 15000));
      armSleep();                       /* 忙起来就别打瞌睡 */
    }

    function stepWork() {
      if (!st.open || !st.working || Date.now() > st.workUntil) { stopWork(); return; }
      var pool = st.workPoses || [];
      if (!pool.length) { stopWork(); return; }
      var k = pick(pool);
      if (pool.length > 1 && k === st.current) k = pick(pool);
      setSprite(k);
      /* 换姿势不啰嗦：只有 1/4 概率配一句话 */
      if (m.lines[k] && Math.random() < 0.25) say(m.lines[k], 2600);
    }

    function stopWork() {
      st.working = false;
      clearInterval(st.workTimer);
      st.workTimer = 0;
      if (st.open && st.current !== 'sleep') setSprite(restPose());
    }

    /* 压力值（0–100）由 src/pet-mood.js 定期送来；分档决定「忙成什么样」 */
    function setPressure(score) {
      score = Math.max(0, Math.min(100, Number(score) || 0));
      st.pressure = score;
      if (!st.open) return;
      var band = bandFor(score);
      if (!band) return;
      if (!band.poses || !band.poses.length) return;
      startWork(band.poses, band.everyMs, band.workMs || 120000);
    }

    /* 当前任务难度（low/mid/high）→ 单张姿势 */
    function setTask(difficulty) {
      var map = m.difficultyPoses || null;
      if (!map || !st.open) return;
      var key = map[difficulty] || map.mid;
      if (!key) return;
      wake();
      setSprite(key, 3200);
    }

    function wake() {
      if (st.current === 'sleep') setSprite(restPose());
      armSleep();
    }

    /* ---------- 互动 ---------- */
    function poke() {
      stopWork();
      wake();
      var key = pick(m.reactions || ['idle']);
      setSprite(key, REACTION_HOLD);
      say(m.lines[key], 3000);
      root.classList.remove('hop');
      void root.offsetWidth;
      root.classList.add('hop');
    }

    /* ---------- 信号 ---------- */
    function signal(name, payload) {
      if (!st.open) return false;
      /* 压力值 / 任务难度：不是固定姿势，走分档与映射 */
      if (name === 'pressure') { setPressure(payload && payload.score != null ? payload.score : payload); return true; }
      if (name === 'task') { setTask(payload && payload.difficulty); return true; }

      var sig = m.signals && m.signals[name];
      if (!sig) return false;
      wake();
      if (sig.work) {                       /* 进入「工作中」模式 */
        if (sig.lines) say(sig.lines, 3000);
        startWork(sig.poses || (bandFor(st.pressure || 0) || {}).poses, sig.everyMs, sig.work);
        return true;
      }
      setSprite(sig.key, sig.hold);
      say(sig.lines || m.lines[sig.key], 3200);
      return true;
    }

    /* ---------- 开关 ---------- */
    function setOpen(open, silent) {
      var el = build();
      open = !!open;
      st.open = open;
      el.hidden = !open;
      var nav = navEl();
      if (nav) nav.setAttribute('aria-expanded', String(open));
      lsSet(KEY_OPEN, open ? '1' : '0');
      if (open) {
        restorePos();
        if (!st.greeted) {
          st.greeted = true;
          setSprite('greet', 2400);
          if (!silent) say(m.lines.greet, 3400);
          preload();
        } else {
          setSprite(restPose());
        }
        armSleep();
        armDaily();
      } else {
        hideBubble();
        closeMenu();
        clearTimeout(st.sleepTimer);
        clearTimeout(st.revertTimer);
        clearTimeout(st.dailyTimer);
      }
    }

    function toggleFromUser() {
      var now = Date.now();
      if (now - st.lastAt < 300) return;   /* 同一次点击被两条路径处理时去抖 */
      st.lastAt = now;
      setOpen(!st.open);
    }

    /* ---------- 拖动 ---------- */
    function bindPointer() {
      var off = { x: 0, y: 0 }, from = { x: 0, y: 0 };

      root.addEventListener('contextmenu', function (e) {
        e.preventDefault();
        openMenu(instance, e.clientX, e.clientY);
      });
      root.addEventListener('keydown', function (e) {
        if ((e.shiftKey && e.key === 'F10') || e.key === 'ContextMenu') {
          e.preventDefault();
          var r = root.getBoundingClientRect();
          openMenu(instance, r.left + r.width / 2, r.top);
        }
      });

      root.addEventListener('pointerdown', function (e) {
        if (e.button != null && e.button !== 0) return;
        var r = root.getBoundingClientRect();
        off.x = e.clientX - r.left; off.y = e.clientY - r.top;
        from.x = e.clientX; from.y = e.clientY;
        st.dragging = true; st.moved = 0;
        root.classList.add('dragging');
        try { root.setPointerCapture(e.pointerId); } catch (err) {}
      });
      root.addEventListener('pointermove', function (e) {
        if (!st.dragging) return;
        st.moved = Math.max(st.moved, Math.abs(e.clientX - from.x) + Math.abs(e.clientY - from.y));
        if (st.moved <= 4) return;
        var x = e.clientX - off.x, y = e.clientY - off.y;
        x = Math.max(4, Math.min(window.innerWidth - root.offsetWidth - 4, x));
        y = Math.max(4, Math.min(window.innerHeight - root.offsetHeight - 4, y));
        root.style.left = x + 'px'; root.style.top = y + 'px';
        root.style.bottom = 'auto'; root.style.translate = 'none';
      });
      root.addEventListener('pointerup', function (e) {
        if (!st.dragging) return;
        st.dragging = false;
        root.classList.remove('dragging');
        try { root.releasePointerCapture(e.pointerId); } catch (err) {}
        if (st.moved > 4) lsSet(KEY_POS, JSON.stringify({ left: root.style.left, top: root.style.top }));
        else poke();
      });
      root.addEventListener('keydown', function (e) {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault();
        poke();
      });
      root.addEventListener('pointerenter', wake);
    }

    function restorePos() {
      var p = null;
      try { p = JSON.parse(lsGet(KEY_POS) || 'null'); } catch (e) { p = null; }
      if (!p || !p.left || !p.top) return;
      root.style.left = p.left; root.style.top = p.top;
      root.style.bottom = 'auto'; root.style.translate = 'none';
    }

    function navEl() {
      for (var i = 0; i < NAV_IDS.length; i++) {
        var el = document.querySelector(NAV_IDS[i]);
        if (el) return el;
      }
      return null;
    }
    function isTrigger(t) {
      if (!t || !t.closest) return false;
      for (var i = 0; i < NAV_IDS.length; i++) if (t.closest(NAV_IDS[i])) return true;
      return false;
    }

    var instance = {
      id: m.id, manifest: m,
      open: function () { st.lastAt = Date.now(); setOpen(true); },
      close: function () { st.lastAt = Date.now(); setOpen(false); },
      toggle: toggleFromUser,
      poke: function () { if (st.open) poke(); },
      setState: function (k, hold) { if (st.open) { wake(); setSprite(k, hold); } },
      setPressure: setPressure,
      setTask: setTask,
      signal: signal,
      menu: function (x, y) { openMenu(instance, x == null ? window.innerWidth / 2 : x, y == null ? 120 : y); },
      isOpen: function () { return st.open; },
      isTrigger: isTrigger,
      boot: function () { if (lsGet(KEY_OPEN) !== '0') setOpen(true, true); }
    };
    return instance;
  }

  /* ================= 共享右击菜单 ================= */
  var menuEl = null, menuTarget = null;

  function buildMenu() {
    if (menuEl) return menuEl;
    menuEl = document.createElement('div');
    menuEl.id = 'mascotMenu';
    menuEl.className = 'mascot-menu';
    menuEl.setAttribute('role', 'menu');
    menuEl.hidden = true;
    document.body.appendChild(menuEl);
    menuEl.addEventListener('click', function (e) {
      var b = e.target.closest('[data-act]');
      if (!b) return;
      e.preventDefault();
      runMenu(b.getAttribute('data-act'), b);
      closeMenu();
    });
    document.addEventListener('pointerdown', function (e) {
      if (!menuEl || menuEl.hidden) return;
      if (menuEl.contains(e.target)) return;
      closeMenu();
    }, true);
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeMenu(); });
    return menuEl;
  }

  function itemsFor(inst) {
    var own = (inst.manifest.menu || []).map(function (x) { return x; });
    return own.concat([
      { sep: true },
      { act: 'top',  ico: '↑', label: '回到页面顶部' },
      { act: 'pose', ico: '✦', label: '换个姿势' },
      { sep: true },
      { act: 'hide', ico: '–', label: '先藏起来（点角色可再叫出）' }
    ]);
  }

  function openMenu(inst, x, y) {
    var el = buildMenu();
    menuTarget = inst;
    el.innerHTML = itemsFor(inst).map(function (it) {
      if (it.sep) return '<hr class="mascot-menu-sep">';
      return '<button type="button" class="mascot-menu-item" role="menuitem" data-act="' + it.act + '"' +
        (it.url ? ' data-url="' + it.url + '"' : '') +
        (it.text ? ' data-text="' + it.text.replace(/"/g, '&quot;') + '"' : '') + '>' +
        '<span class="ico">' + it.ico + '</span><span>' + it.label + '</span>' +
        (it.hint ? '<span style="margin-left:auto;opacity:.55;font-size:11px">' + it.hint + '</span>' : '') +
        '</button>';
    }).join('');
    el.hidden = false;
    var r = el.getBoundingClientRect();
    el.style.left = Math.max(8, Math.min(x, window.innerWidth - r.width - 8)) + 'px';
    el.style.top  = Math.max(8, Math.min(y, window.innerHeight - r.height - 8)) + 'px';
    var first = el.querySelector('.mascot-menu-item');
    if (first) first.focus();
  }
  function closeMenu() { if (menuEl) menuEl.hidden = true; menuTarget = null; }

  function runMenu(act, btn) {
    var inst = menuTarget;
    if (act === 'link') {
      var u = btn.getAttribute('data-url');
      try { window.open(u, '_blank', 'noopener'); } catch (e) { location.href = u; }
    } else if (act === 'copy') {
      copyText(btn.getAttribute('data-text'));
    } else if (act === 'top') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else if (act === 'pose' && inst) {
      inst.poke();
    } else if (act === 'hide' && inst) {
      inst.close();
    }
  }

  function copyText(text) {
    function fb() {
      var ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); } catch (e) {}
      ta.remove();
    }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(function () {}, fb);
    else fb();
  }

  /* ================= 启动 ================= */
  function boot() {
    (window.WB_MASCOTS || []).forEach(function (m) {
      var inst = create(m);
      instances.push(inst);
      API[m.id] = inst;
      if (m.alias) window[m.alias] = inst;
      inst.boot();
      /* 压力计可能比桌宠先跑（她懒加载）：把她起来时已有的压力值补上 */
      if (window.__wbPressure) setTimeout(function () { inst.setPressure(window.__wbPressure.score); }, 800);
    });

    /* 卡片触发：document 级委托（注册表会重建卡片） */
    document.addEventListener('click', function (e) {
      for (var i = 0; i < instances.length; i++) {
        if (instances[i].isTrigger(e.target)) { e.preventDefault(); instances[i].toggle(); return; }
      }
    });
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      for (var i = 0; i < instances.length; i++) {
        if (instances[i].isTrigger(e.target)) { e.preventDefault(); instances[i].toggle(); return; }
      }
    });

    /* 引擎是懒加载的：她出现前站点可能已发过信号，取最后一条补上 */
    var q = window.__wbPetQueue;
    if (q && q.length) {
      var last = q[q.length - 1];
      q.length = 0;
      setTimeout(function () { if (last) window.WB_MASCOT_SIGNAL(last.n); }, 600);
    }
  }

  /* 全局信号分发：任意角色在 manifest.signals 里声明了就响应 */
  window.WB_MASCOT_SIGNAL = function (name, payload) {
    var hit = false;
    instances.forEach(function (inst) { if (inst.signal(name, payload)) hit = true; });
    return hit;
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
