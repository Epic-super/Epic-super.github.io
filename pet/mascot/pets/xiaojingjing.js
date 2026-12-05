/* ===========================================================
   角色数据 · 小鲸鲸（鲸鱼娘）
   —— 只放「数据」，行为全在 pet/mascot/mascot-core.js。
      加新角色 = 复制本文件改字段 + 放一套立绘 + 注册表加一条，不动引擎。

   立绘：dsh-whale-musume（MIT © 2026 Sutera-Diffusus）
        https://github.com/Sutera-Diffusus/dsh-whale-musume
        这里收了 38 张：常驻/反应/日常/节日/工作（含抱笔记本系列），
        原库共 92 张 / 12.1MB，来源与许可见 pet/xiaojingjing/NOTICE.md
   =========================================================== */
window.WB_MASCOTS = (window.WB_MASCOTS || []).concat([{
  id: 'xiaojingjing',
  name: '小鲸鲸',
  alias: 'XiaoJingjing',        /* 兼容旧调用：window.XiaoJingjing */
  dir: 'pet/xiaojingjing/sprites/',
  size: 150,
  style: '',

  sprites: {
    /* 常驻与状态 */
    idle: 'idle-cute.webp', greet: 'greet.webp', sleep: 'sleep.webp', night: 'night.webp',
    /* 点击反应 */
    head: 'react-head.webp', belly: 'react-belly.webp', tail: 'react-tail.webp',
    blush: 'blush.webp', wink: 'wink.webp', heart: 'meme-heart.webp',
    smug: 'meme-smug.webp', kyun: 'meme-kyun.webp',
    /* 日常轮播 */
    coffee: 'daily-coffee.webp', stretch: 'daily-stretch.webp', fishing: 'daily-fishing.webp',
    /* 节日 */
    spring: 'festival-spring.webp', halloween: 'festival-halloween.webp',
    midautumn: 'festival-midautumn.webp', christmas: 'festival-christmas.webp',
    /* 通用情绪 / 信号 */
    celebrate: 'celebrate.webp', thinking: 'thinking.webp', star: 'star.webp',
    /* 工作系列（抱笔记本电脑） */
    pickup: 'pickup.webp',          /* 伸手抱起 */
    running: 'running.webp',        /* 抱着笔记本往前跑 */
    tool: 'tool.webp',              /* 抱着笔记本跑工具（齿轮） */
    deadline: 'work-deadline.webp', /* 赶稿，满头汗 */
    workDebug: 'workDebug.webp',    /* 放大镜查 bug */
    workReview: 'workReview.webp',  /* 拿着看评审 */
    workDeploy: 'workDeploy.webp',  /* 部署操作台 */
    workSlack: 'workSlack.webp',    /* 抱电脑打盹（摸鱼） */
    workSlackPhone: 'workSlackPhone.webp', /* 桌上电脑刷手机 */
    workMeeting: 'workMeeting.webp',/* 白板 + 教鞭开会 */
    workIdea: 'workIdea.webp',      /* 灵感灯泡 */
    workRam: 'workRam.webp',        /* 抱着电脑算内存 */
    workBoss: 'workBoss.webp',      /* 抱着电脑被叫走 */
    workPat: 'workPat.webp',        /* 抱着电脑被摸头 */
    workCelebrate: 'workCelebrate.webp',   /* 收工撒花 */
    worksleep: 'work-sleep.webp'    /* 趴电脑上睡（深夜瞌睡用） */
  },
  eager: ['idle', 'greet'],
  reactions: ['head', 'belly', 'tail', 'blush', 'wink', 'heart', 'smug', 'kyun'],
  daily: ['coffee', 'stretch', 'fishing'],

  /* 节日按公历区间近似（不查农历） */
  festivals: [
    { key: 'spring',    from: [1, 20],  to: [2, 20] },
    { key: 'midautumn', from: [9, 10],  to: [10, 10] },
    { key: 'halloween', from: [10, 25], to: [11, 1] },
    { key: 'christmas', from: [12, 18], to: [12, 26] }
  ],
  night: { key: 'night', from: 23, to: 6 },
  sleepNight: 'worksleep',        /* 深夜静置 → 趴电脑上睡 */

  /* 压力值分档（0–100，由 src/pet-mood.js 按逾期/今日截止/在办数算出）
     越忙：轮换越快、姿势越紧绷、越会出现 deadline/摸鱼摆烂这种真实反应 */
  pressureBands: [
    { max: 20,  everyMs: 45000, workMs: 120000, poses: ['coffee', 'stretch', 'workSlackPhone', 'fishing', 'workIdea'] },
    { max: 50,  everyMs: 26000, workMs: 150000, poses: ['workReview', 'workRam', 'tool', 'workIdea', 'workMeeting'] },
    { max: 75,  everyMs: 16000, workMs: 180000, poses: ['tool', 'workDebug', 'workReview', 'deadline', 'workMeeting'] },
    { max: 100, everyMs: 11000, workMs: 240000, poses: ['deadline', 'workDebug', 'workBoss', 'workSlack', 'tool'] }
  ],

  /* 当前任务难度 → 单张姿势 */
  difficultyPoses: { low: 'workIdea', mid: 'workReview', high: 'workDebug' },

  /* 「工作中」模式：在这个模式下她会抱着笔记本轮流摆各种工作姿势 */
  workCycle: {
    everyMs: 12000,
    poses: ['running', 'tool', 'workDebug', 'workReview', 'workDeploy', 'workIdea',
            'workRam', 'workMeeting', 'workPat', 'workSlack', 'workBoss', 'deadline', 'workCelebrate']
  },

  /* 站点事件 → 姿势（src/pet-signal.js 发来）；work: 毫秒数 = 进入「工作中」模式 */
  signals: {
    'checkin':     { key: 'celebrate', hold: 3400, lines: ['今天也打卡了，我看见了。', '连续没断，厉害。'] },
    'todo-done':   { key: 'star',      hold: 2600, lines: ['又清掉一条。', '清单短一点了。'] },
    'quiz-open':   { key: 'thinking',  hold: 3000, lines: ['题库啊……我陪你。', '慢慢来，别跳步。'] },
    'focus-start': { key: 'deadline',  hold: 3000, lines: ['专注模式，我不吵。', '这段时间交给我守着。'] },
    'work-busy':   { work: 90000, lines: ['抱着电脑，别催。', '这个我盯着。'] },
    'work-done':   { key: 'workCelebrate', hold: 3400, lines: ['收工。', '跑完了，你看。'] }
  },

  lines: {
    greet:  ['我来了，今天也一起。', '……啊，你在。', '鲸鱼娘报到。'],
    head:   ['嗯……别摸头啦。', '头发会乱的。', '再摸一下也行。'],
    belly:  ['呀——那里不行！', '……痒。', '肚子不是按钮。'],
    tail:   ['尾、尾巴！', '拽尾巴会疼的。', '这条尾巴是我的。'],
    blush:  ['别、别盯着看。', '……有那么好看吗。', '脸好热。'],
    wink:   ['交给我吧。', '懂了。', '走起。'],
    heart:  ['……给你。', '这个，收下。', '别、别误会。'],
    smug:   ['哼，我就知道。', '小意思。', '这也要我教？'],
    kyun:   ['！？', '……心脏有点吵。', '别突然靠这么近。'],
    coffee: ['……续命。', '要喝吗？', '第三杯了。'],
    stretch:['伸个懒腰。', '坐太久了，你也起来动动。', '咔。'],
    fishing:['……在钓鱼，别喊。', '钓到就分你。', '今天手气不错。'],
    night:  ['这么晚还在。', '夜深了，别熬。', '我陪你到这儿。'],
    sleep:  ['……（睡着了）', 'Zzz…', '再五分钟。'],
    /* 工作系列：只在换到这张时偶尔说一句（引擎按概率播） */
    running:       ['抱好了，走。'],
    tool:          ['工具在跑，我盯着。'],
    deadline:      ['……还有多少？'],
    workDebug:     ['这里不对。', '找到了。'],
    workReview:    ['我再看一遍。'],
    workDeploy:    ['要上线了，屏住呼吸。'],
    workSlack:     ['……就眯一下。'],
    workSlackPhone:['休息五分钟。'],
    workMeeting:   ['这条先说。', '记一下。'],
    workIdea:      ['啊，有了。'],
    workRam:       ['内存还够。'],
    workBoss:      ['有人叫我……'],
    workPat:       ['嗯？'],
    workCelebrate: ['成了！', '收工撒花。']
  },

  /* 右击菜单里「角色专属」的项；通用项（回顶部/换姿势/藏起来）由引擎自动追加。
     pose/poseHold = 打开前先摆个姿势；work = 打开后进入「工作中」模式多久 */
  menu: [
    { act: 'link', ico: '⌘', label: '打开 DSH 网页版', hint: '127.0.0.1:3080',
      url: 'http://127.0.0.1:3080', pose: 'running', poseHold: 2600, work: 90000 },
    { act: 'link', ico: '📚', label: '王道刷题（本地）', hint: '127.0.0.1:8790',
      url: 'http://127.0.0.1:8790', pose: 'pickup', poseHold: 1800, work: 90000 },
    { act: 'copy', ico: '🖥', label: '复制 DSH 桌面端路径', text: '<本地路径> Desktop\\DSH Desktop.exe' }
  ]
}]);
