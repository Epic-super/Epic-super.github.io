/* 月读空间 · Live2D 舞台组件（2026-11-08）
 *
 * 把 amadeus/atri 那套 Cubism 4 渲染抽成可复用组件，让月读空间的角色区能挂真 Live2D。
 * 设计原则：
 *   1. 不自带模型 —— 模型路径由调用方给。默认指向项目里现成的 marisa 模型做「演示」，
 *      换成辉夜/八千代的正式模型时只改 modelUrl，不动代码。
 *   2. 引擎懒加载 —— 三个 vendor 脚本按需注入，没点「Live2D」就不下载 800KB。
 *   3. 失败必须可降级 —— 任何异常都 reject，调用方保留 SVG 版本继续跑。
 *
 * 用法：
 *   var stage = await Live2DStage.create(canvas, {
 *     base: '../../amadeus/vendor/',
 *     modelUrl: '../../amadeus/models/atri/marisa.model3.json'
 *   });
 *   stage.setExpression('f01');      // 表情索引或名字
 *   stage.playMotion('Tapzs1');      // 动作组
 *   stage.setMouth(0.8);             // 口型 0~1（TTS 驱动）
 *   stage.lookAt(0.3, -0.2);         // 视线 -1~1
 *   stage.resize();
 */
(function () {
  'use strict';

  var engineCache = {};

  function loadScript(src) {
    return new Promise(function (res, rej) {
      var s = document.createElement('script');
      s.src = src;
      s.async = true;
      s.onload = function () { res(true); };
      s.onerror = function () { rej(new Error('脚本加载失败 ' + src)); };
      document.head.appendChild(s);
    });
  }

  function ensureEngine(base) {
    if (window.PIXI && window.PIXI.live2d && window.PIXI.live2d.Live2DModel) return Promise.resolve(true);
    if (engineCache[base]) return engineCache[base];
    engineCache[base] = loadScript(base + 'pixi.min.js')
      .then(function () { return loadScript(base + 'live2dcubismcore.min.js'); })
      .then(function () { return loadScript(base + 'pixi-live2d-display.cubism4.js'); })
      .then(function () {
        if (!(window.PIXI && window.PIXI.live2d && window.PIXI.live2d.Live2DModel)) {
          throw new Error('引擎未就绪（PIXI.live2d 缺失）');
        }
        return true;
      })
      .catch(function (e) { engineCache[base] = null; throw e; });
    return engineCache[base];
  }

  function create(canvas, opts) {
    opts = opts || {};
    var base = opts.base || '../../amadeus/vendor/';
    var modelUrl = opts.modelUrl || '../../amadeus/models/atri/marisa.model3.json';

    return ensureEngine(base).then(function () {
      var L2D = window.PIXI.live2d.Live2DModel;
      if (L2D.registerTicker && window.PIXI.Ticker) L2D.registerTicker(window.PIXI.Ticker);

      function box() {
        var r = canvas.parentElement ? canvas.parentElement.getBoundingClientRect() : { width: 300, height: 360 };
        return {
          w: Math.max(180, Math.round(r.width || 300)),
          h: Math.max(180, Math.round(r.height || 360))
        };
      }

      var z0 = box();
      var app = new window.PIXI.Application({
        view: canvas, width: z0.w, height: z0.h, transparent: true,
        resolution: Math.min(2, window.devicePixelRatio || 1), antialias: true, autoStart: true
      });

      return L2D.from(modelUrl).then(function (model) {
        app.stage.addChild(model);
        var state = { look: { x: 0, y: 0, tx: 0, ty: 0 }, mouth: 0 };

        function fit() {
          var mw = model.width || 0, mh = model.height || 0;
          if (mw < 10 || mh < 10) return;
          var z = box(), s = Math.min(z.w / mw, z.h / mh) * 0.98;
          model.anchor.set(0, 0);
          model.scale.set(s);
          model.x = (z.w - mw * s) / 2;
          model.y = (z.h - mh * s) / 2;
        }

        function resize() {
          var z = box();
          app.renderer.resize(z.w, z.h);
          fit();
        }
        fit();

        // 待机动作循环 + 口型/视线插值
        var nextIdle = 0;
        app.ticker.add(function () {
          var mm = model.internalModel && model.internalModel.motionManager;
          if (mm && mm.isFinished && mm.isFinished() && Date.now() > nextIdle) {
            playMotion('Idle');
            nextIdle = Date.now() + 4000 + Math.random() * 4000;
          }
          state.look.x += (state.look.tx - state.look.x) * 0.12;
          state.look.y += (state.look.ty - state.look.y) * 0.12;
          try {
            var core = model.internalModel.coreModel;
            core.setParamFloat('ParamAngleX', state.look.x * 30, 1);
            core.setParamFloat('ParamAngleY', state.look.y * 20, 1);
            core.setParamFloat('ParamMouthOpenY', state.mouth, 1);
          } catch (_) { }
        });

        function playMotion(group) {
          try {
            var mm = model.internalModel.motionManager;
            var defs = mm && mm.definitions && mm.definitions[group];
            if (defs && defs.length) {
              model.motion(group, Math.floor(Math.random() * defs.length), 3);
              return true;
            }
          } catch (_) { }
          return false;
        }

        function setExpression(name) {
          try {
            if (typeof name === 'number') { model.expression(name); return true; }
            model.expression(name);
            return true;
          } catch (_) { return false; }
        }

        function setMouth(v) { state.mouth = Math.max(0, Math.min(1, Number(v) || 0)); }
        function lookAt(x, y) {
          state.look.tx = Math.max(-1, Math.min(1, Number(x) || 0));
          state.look.ty = Math.max(-1, Math.min(1, Number(y) || 0));
        }

        if (window.ResizeObserver && canvas.parentElement) {
          new ResizeObserver(resize).observe(canvas.parentElement);
        }
        window.addEventListener('resize', resize);

        return {
          model: model, app: app, resize: resize, fit: fit,
          playMotion: playMotion, setExpression: setExpression,
          setMouth: setMouth, lookAt: lookAt,
          motionGroups: function () {
            try { return Object.keys(model.internalModel.motionManager.definitions || {}); } catch (_) { return []; }
          },
          expressionNames: function () {
            try {
              var d = model.internalModel.motionManager.expressionManager;
              return (d && d.definitions) ? d.definitions.map(function (x) { return x.Name || x.name; }) : [];
            } catch (_) { return []; }
          }
        };
      });
    });
  }

  window.Live2DStage = { create: create, ensureEngine: ensureEngine };
})();
