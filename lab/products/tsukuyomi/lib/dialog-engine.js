/* 月读空间 · 2D Live 对话引擎（自制，MIT）
   台词库 → 意图路由 → 情绪状态机 → 表情/口型/TTS 联动 → 记忆与双人对唱。
   设计原则：零外部依赖、离线可跑；LLM 只作为可选增强（window.TSUKUYOMI_LLM 存在时才走）。
   用法：
     var dlg = TSUKUYOMI.createDialog({ stages:{kaguya:s1, yachiyo:s2}, chars:{kaguya:k, yachiyo:y} });
     dlg.respond('kaguya', '你今天累不累？');
     dlg.duet();                                  // 双人互动
     dlg.idle(true);                               // 每 12~26 秒自动说一句      */
(function (global) {
  'use strict';

  var EMOTION_EXPR = {
    kaguya: { greeting: 'normal', genki: 'genki', shy: 'shy', sad: 'sad', sing: 'sing', aboutYachiyo: 'shy' },
    yachiyo: { greeting: 'normal', genki: 'genki', smile: 'smile', serious: 'serious', sing: 'sing', aboutKaguya: 'smile' }
  };

  var ROUTES = [
    { k: 'sing', w: 10, re: /唱|歌|曲|音乐|舞台|演唱|live|Live|演出|麦克风|耳机/ },
    { k: 'greeting', w: 8, re: /你好|您好|在吗|嗨|哈喽|hi|hello|早上好|晚上好|初次见面|好久不见/ },
    { k: 'sad', w: 7, re: /累|难过|难受|失败|放弃|压力|撑不住|考不上|焦虑|孤独|失落|哭|崩溃|失眠/ },
    { k: 'genki', w: 7, re: /开心|太棒|成功|过了|上岸|赢了|爽|好耶|哈哈|兴奋|进步/ },
    { k: 'shy', w: 5, re: /喜欢|爱你|可爱|漂亮|好看|心动|表白|抱|亲/ },
    { k: 'aboutPartner', w: 6, re: /八千代|ヤチヨ|yachiyo|前辈|对手|对手吗/ },
    { k: 'aboutPartner', w: 6, re: /辉夜|かぐや|kaguya|小辉夜|新人|后辈/ },
    { k: 'serious', w: 4, re: /为什么|怎么才能|方法|建议|教我|标准|目标|计划|练习/ }
  ];

  function pick(arr) { return arr && arr.length ? arr[Math.floor(Math.random() * arr.length)] : ''; }
  function norm(s) { return String(s == null ? '' : s).trim(); }

  function createDialog(cfg) {
    cfg = cfg || {};
    var stages = cfg.stages || {};
    var chars = cfg.chars || {};
    var onSay = typeof cfg.onSay === 'function' ? cfg.onSay : function () {};
    var useLLM = cfg.useLLM !== false;
    var mem = {
      turns: 0,
      said: { kaguya: 0, yachiyo: 0 },
      mood: { kaguya: 'normal', yachiyo: 'normal' },
      lastTopic: null,
      history: []
    };
    var idleTimer = 0;

    function emotionGroup(charId, intent) {
      var ch = chars[charId] || {};
      var lines = ch.lines || {};
      if (intent === 'aboutPartner') {
        var partnerKey = charId === 'kaguya' ? 'aboutYachiyo' : 'aboutKaguya';
        return lines[partnerKey] ? partnerKey : (lines.greeting ? 'greeting' : Object.keys(lines)[0]);
      }
      if (lines[intent] && lines[intent].length) return intent;
      var fallback = ['greeting', 'genki', 'smile', 'normal'];
      for (var i = 0; i < fallback.length; i++) if (lines[fallback[i]]) return fallback[i];
      return Object.keys(lines)[0];
    }

    function say(charId, text, group) {
      var stage = stages[charId];
      var ch = chars[charId] || {};
      var ex = (EMOTION_EXPR[charId] || {})[group] || 'normal';
      if (stage) {
        if (ch.expressions && ch.expressions[ex]) stage.setExpression(ex);
        if (ch.motions && ch.motions[group === 'sing' ? 'sing' : (group === 'genki' ? 'wave' : 'idle')]) {
          stage.setMotion(group === 'sing' ? 'sing' : (group === 'genki' ? 'wave' : 'idle'));
        }
        stage.speak(text, { expression: ex });
      }
      mem.said[charId] = (mem.said[charId] || 0) + 1;
      mem.mood[charId] = ex;
      mem.history.push({ t: Date.now(), who: charId, text: text, group: group });
      if (mem.history.length > 60) mem.history.shift();
      onSay({ who: charId, name: ch.name || charId, text: text, group: group, expression: ex });
      return { who: charId, text: text, group: group, expression: ex };
    }

    function route(text) {
      var best = null;
      for (var i = 0; i < ROUTES.length; i++) {
        var r = ROUTES[i];
        if (r.re.test(text)) { if (!best || r.w > best.w) best = r; }
      }
      return best ? best.k : null;
    }

    function localReply(charId, text) {
      var ch = chars[charId] || {};
      var lines = ch.lines || {};
      var intent = route(text);
      var group = emotionGroup(charId, intent);
      var pool = lines[group] || [];
      return { group: group, text: pick(pool) };
    }

    function llmReply(charId, text) {
      var fn = global.TSUKUYOMI_LLM;
      if (!useLLM || typeof fn !== 'function') return Promise.resolve(null);
      var ch = chars[charId] || {};
      var prompt = [
        '你在扮演《超辉夜姬》月读空间里的角色「' + (ch.name || charId) + '」。',
        '设定锚点：' + (ch.canon || '') + '。关系：' + JSON.stringify(ch.relations || []) + '。',
        '说话风格：口语、短句、有角色口癖，不复述设定，不解释自己是 AI。',
        '用户说：' + text,
        '只输出一句角色台词（不超过 40 字）。'
      ].join('\n');
      var timeout = new Promise(function (res) { setTimeout(function () { res(null); }, 8000); });
      var call = Promise.resolve().then(function () { return fn(prompt, { charId: charId, mem: mem }); }).catch(function () { return null; });
      return Promise.race([call, timeout]).then(function (v) { return norm(v) || null; });
    }

    return {
      mem: mem,
      chars: chars,
      respond: function (charId, userText) {
        mem.turns++;
        var text = norm(userText);
        if (!text) return Promise.resolve(null);
        return llmReply(charId, text).then(function (llm) {
          if (llm) {
            var intent = route(text);
            var group = emotionGroup(charId, intent);
            mem.lastTopic = intent || group;
            return say(charId, llm, group);
          }
          var r = localReply(charId, text);
          mem.lastTopic = route(text) || r.group;
          return say(charId, r.text, r.group);
        });
      },
      /* 双人互动：A 抛一句，B 接一句，来回 2~3 轮 */
      duet: function (turns) {
        var order = cfg.duetOrder || ['yachiyo', 'kaguya'];
        var n = Math.max(2, Math.min(6, turns || 3));
        var out = [];
        for (var i = 0; i < n; i++) {
          var who = order[i % order.length];
          var ch = chars[who] || {};
          var key = who === 'kaguya' ? 'aboutYachiyo' : 'aboutKaguya';
          var pool = (ch.lines || {})[key] || (ch.lines || {}).greeting || [];
          if (!pool.length) continue;
          out.push(say(who, pick(pool), key));
        }
        return out;
      },
      say: say,
      idle: function (on) {
        if (idleTimer) { clearInterval(idleTimer); idleTimer = 0; }
        if (!on) return;
        idleTimer = setInterval(function () {
          var ids = Object.keys(chars);
          if (!ids.length) return;
          var who = ids[Math.floor(Math.random() * ids.length)];
          var pool = ((chars[who] || {}).lines || {}).greeting || [];
          if (pool.length) say(who, pick(pool), 'greeting');
        }, 12000 + Math.random() * 14000);
      },
      stats: function () {
        return { turns: mem.turns, said: mem.said, mood: mem.mood, lastTopic: mem.lastTopic, history: mem.history.slice(-12) };
      },
      destroy: function () { if (idleTimer) clearInterval(idleTimer); idleTimer = 0; }
    };
  }

  global.TSUKUYOMI = global.TSUKUYOMI || {};
  global.TSUKUYOMI.createDialog = createDialog;
  global.TSUKUYOMI.EMOTION_EXPR = EMOTION_EXPR;
})(typeof window !== 'undefined' ? window : this);
