/* 月读空间 · 2D Live 分层驱动（自制，MIT）
   与 tsukuyomi.html 内联版同源，抽成可复用模块：
   输入一份角色包 JSON（layers + rig + expressions + motions + lipsync + voice），
   输出一套可驱动的 SVG 舞台：眨眼 / 视线跟随 / 口型 / 呼吸 / 头倾 / 表情 / 动作。
   用法：
     var stage = TSUKUYOMI.createStage(document.querySelector('#svg'), kaguyaData);
     stage.setExpression('genki');
     stage.speak('这一句我练了三百遍！');
     stage.destroy();                                                  */
(function (global) {
  'use strict';
  var NS = 'http://www.w3.org/2000/svg';

  function el(tag, attrs, parent) {
    var e = document.createElementNS(NS, tag);
    if (attrs) for (var k in attrs) { if (attrs[k] !== undefined && attrs[k] !== null) e.setAttribute(k, attrs[k]); }
    if (parent) parent.appendChild(e);
    return e;
  }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function rand(a, b) { return a + Math.random() * (b - a); }

  function createStage(svg, ch, opts) {
    opts = opts || {};
    if (!svg) throw new Error('createStage: svg element required');
    if (!ch || !ch.layers || !ch.layers.length) throw new Error('createStage: character data required');
    svg.setAttribute('viewBox', ch.viewBox || '0 0 300 360');

    var refs = {};
    var layerGroups = {};
    var root = el('g', { id: 'tsk-root' }, svg);

    function buildShape(s, parent) {
      var attrs = {};
      for (var k in s) {
        if (k === 't' || k === 'n' || k === 'shapes') continue;
        attrs[k] = s[k];
      }
      var node = el(s.t === 'g' ? 'g' : s.t, attrs, parent);
      if (s.n) refs[s.n] = node;
      if (s.shapes) for (var i = 0; i < s.shapes.length; i++) buildShape(s.shapes[i], node);
      return node;
    }

    var layers = ch.layers.slice().sort(function (a, b) { return (a.z || 0) - (b.z || 0); });
    for (var li = 0; li < layers.length; li++) {
      var L = layers[li];
      var g = el('g', { id: 'tsk-layer-' + L.id }, root);
      layerGroups[L.id] = g;
      var shapes = L.shapes || [];
      for (var si = 0; si < shapes.length; si++) buildShape(shapes[si], g);
    }

    var rig = ch.rig || {};
    var eyes = (rig.eyes || []).map(function (e) {
      return {
        iris: refs[e.iris] || null,
        lid: refs[e.lid] || null,
        cx: e.cx || 150, lidY: e.lidY || 139, lidH: e.lidH || 34
      };
    });
    var mouth = { arc: refs[(rig.mouth || {}).arc] || null, open: refs[(rig.mouth || {}).open] || null };
    var brows = (rig.brows || []).map(function (b) { return { node: refs[b.id] || null, cx: b.cx || 150 }; });
    var blush = (rig.blush || []).map(function (n) { return refs[n]; }).filter(Boolean);

    var st = {
      ex: 'normal',
      eyeOpen: 1,
      blinkT: 0,
      blinkNext: rand(1200, 4200),
      blinkDur: 150,
      speaking: false,
      speakEnd: 0,
      mouth: 0,
      mouthTarget: 0,
      gaze: { x: 0, y: 0, tx: 0, ty: 0 },
      motion: 'idle',
      t: 0,
      paused: false
    };
    var expr = (ch.expressions || {})[st.ex] || { browY: 0, browRot: 0, blush: 0.5, mouth: 'arc', eyeOpen: 1 };
    var motion = (ch.motions || {})[st.motion] || { bob: 2.2, tilt: 0.6, sway: 1.4, dur: 4200 };

    function applyExpression(name) {
      var e = (ch.expressions || {})[name];
      if (!e) return false;
      expr = e;
      st.ex = name;
      if (brows.length) {
        for (var i = 0; i < brows.length; i++) {
          if (!brows[i].node) continue;
          var dir = i === 0 ? -1 : 1;
          brows[i].node.setAttribute('transform',
            'translate(0,' + (e.browY || 0) + ') rotate(' + ((e.browRot || 0) * dir) + ' ' + brows[i].cx + ' 130)');
        }
      }
      for (var b = 0; b < blush.length; b++) blush[b].setAttribute('opacity', e.blush == null ? 0.5 : e.blush);
      return true;
    }

    function setMotion(name) {
      var m = (ch.motions || {})[name];
      if (!m) return false;
      motion = m;
      st.motion = name;
      return true;
    }

    function speak(text, o) {
      o = o || {};
      if (!text) return;
      st.speaking = true;
      var perChar = o.perChar || 118;
      st.speakEnd = performance.now() + Math.max(700, String(text).length * perChar);
      if (o.expression && (ch.expressions || {})[o.expression]) applyExpression(o.expression);
      var voice = ch.voice || {};
      if (o.tts !== false && global.speechSynthesis && global.SpeechSynthesisUtterance) {
        try {
          global.speechSynthesis.cancel();
          var u = new global.SpeechSynthesisUtterance(String(text));
          u.lang = o.lang || voice.lang || 'zh-CN';
          u.pitch = o.pitch || voice.pitch || 1.2;
          u.rate = o.rate || voice.rate || 1.0;
          u.volume = o.volume == null ? (voice.volume == null ? 1 : voice.volume) : o.volume;
          u.onend = function () { st.speaking = false; };
          global.speechSynthesis.speak(u);
        } catch (err) { /* 语音不可用时仅保留口型 */ }
      }
      if (o.onStart) o.onStart();
      return st.speakEnd;
    }

    function lookAt(nx, ny) {
      // nx/ny 为 -1..1 的归一化视线偏移
      st.gaze.tx = clamp(nx, -1, 1);
      st.gaze.ty = clamp(ny, -1, 1);
    }

    var rafId = 0, last = 0;
    function frame(now) {
      rafId = global.requestAnimationFrame(frame);
      if (!last) last = now;
      var dt = Math.min(64, now - last); last = now;
      if (st.paused) return;
      st.t += dt;

      /* 眨眼 */
      st.blinkNext -= dt;
      if (st.blinkNext <= 0 && st.blinkT <= 0) { st.blinkT = st.blinkDur; st.blinkNext = rand(1600, 5200); }
      var blinkAmt = 0;
      if (st.blinkT > 0) {
        st.blinkT -= dt;
        var p = 1 - Math.max(0, st.blinkT) / st.blinkDur;
        blinkAmt = p < 0.5 ? p * 2 : (1 - p) * 2;
      }
      var openBase = expr.eyeOpen == null ? 1 : expr.eyeOpen;
      for (var i = 0; i < eyes.length; i++) {
        var eye = eyes[i];
        if (!eye) continue;
        var forced = expr.eyeClose && expr.eyeClose[i] ? 1 : 0;
        var closure = clamp(Math.max(blinkAmt, forced), 0, 1) * 0.94 + (1 - openBase) * 0.5;
        if (eye.lid) eye.lid.setAttribute('height', (eye.lidH * clamp(closure, 0, 1)).toFixed(2));
        if (eye.iris) {
          st.gaze.x += (st.gaze.tx - st.gaze.x) * 0.12;
          st.gaze.y += (st.gaze.ty - st.gaze.y) * 0.12;
          eye.iris.setAttribute('transform', 'translate(' + (st.gaze.x * 3.2).toFixed(2) + ',' + (st.gaze.y * 2.6).toFixed(2) + ')');
        }
      }

      /* 口型 */
      if (st.speaking) {
        if (now > st.speakEnd) { st.speaking = false; st.mouthTarget = 0; }
        else if (Math.random() < 0.28) st.mouthTarget = rand(0.15, 1);
      }
      st.mouth += (st.mouthTarget - st.mouth) * 0.35;
      if (mouth.open) {
        var mo = clamp(st.mouth, 0, 1);
        mouth.open.setAttribute('opacity', mo > 0.04 ? 1 : 0);
        mouth.open.setAttribute('transform', 'translate(0,' + (st.gaze.y * 1.4).toFixed(2) + ') scale(1,' + (0.32 + mo * 1.05).toFixed(3) + ')');
        mouth.open.setAttribute('transform-origin', '150 192');
      }
      if (mouth.arc) mouth.arc.setAttribute('opacity', st.mouth > 0.14 ? 0 : 1);

      /* 呼吸 / 头倾 / 摇摆 */
      var cyc = st.t / (motion.dur || 4200) * Math.PI * 2;
      var bob = Math.sin(cyc) * (motion.bob || 2);
      var sway = Math.sin(cyc * 0.5) * (motion.sway || 1);
      var tilt = Math.sin(cyc * 0.5 + 0.6) * (motion.tilt || 0.6) + st.gaze.x * 1.6;
      root.setAttribute('transform',
        'translate(' + sway.toFixed(2) + ',' + bob.toFixed(2) + ') rotate(' + tilt.toFixed(2) + ' 150 200)');
    }

    rafId = global.requestAnimationFrame(frame);

    return {
      data: ch,
      refs: refs,
      layers: layerGroups,
      state: st,
      setExpression: applyExpression,
      setMotion: setMotion,
      speak: speak,
      lookAt: lookAt,
      pause: function (v) { st.paused = !!v; },
      expressions: function () { return Object.keys(ch.expressions || {}); },
      motions: function () { return Object.keys(ch.motions || {}); },
      destroy: function () {
        if (rafId) global.cancelAnimationFrame(rafId);
        rafId = 0;
        if (svg && root && root.parentNode === svg) svg.removeChild(root);
      }
    };
  }

  global.TSUKUYOMI = global.TSUKUYOMI || {};
  global.TSUKUYOMI.createStage = createStage;
  global.TSUKUYOMI.version = '0.1.0';
})(typeof window !== 'undefined' ? window : this);
