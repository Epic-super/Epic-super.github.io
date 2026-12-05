# 月读空间 · 2D Live 对话子系统（八千代 × 辉夜）

自制（MIT）的《超辉夜姬》致敬实现：**分层 2D Live 角色 + 台词/对话引擎 + 月读空间场景**，
按 `spec.json` 里落地的「集成标准」逐项验收，由 `wb-local/scripts/tsukuyomi-iter` 每小时巡检并自主迭代。

> 声明：本目录全部图形、台词、动作均为自制；**不含任何官方素材**（官方形象 / 曲目 / 立绘需授权，一律隔离在私有层）。
> 角色锚点按作品公开设定提炼，不确定项在 `spec.json` 标 `calibrated:false`，由迭代轮校准。

## 目录

```
tsukuyomi/
├── spec.json              # 集成标准（角色锚点 / 场景锚点 / 评分门槛 / 迭代分级）
├── stage.html             # 双角色验证舞台（表情·动作·对话·双人对唱·自动闲聊）
├── characters/
│   ├── kaguya.json        # 辉夜角色包（分层 + rig + 表情 + 动作 + 口型 + 语音 + 台词）
│   └── yachiyo.json       # 八千代角色包
└── lib/
    ├── layered-stage.js   # 分层驱动：眨眼 / 视线 / 口型 / 呼吸 / 头倾 / 表情 / 动作
    └── dialog-engine.js   # 对话引擎：意图路由 → 情绪状态机 → 表情·口型·TTS → 记忆 / 对唱
```

打开方式（必须走 HTTP，角色包用 fetch 读取）：

```
http://127.0.0.1:8080/lab/products/tsukuyomi/stage.html
```

## 角色包结构

| 字段 | 作用 | 验收门槛（见 spec.json） |
|------|------|--------------------------|
| `layers[]` | 分层 SVG：`{id,z,shapes[]}`，shape 带 `n` 即为可驱动部件 | ≥ 9 层 |
| `rig` | 驱动接线：眼（iris/lid）、口（arc/open）、眉、腮红 | 全部指向存在的部件 |
| `expressions` | 表情预设：眉位移/腮红/口型/睁眼度/单眼闭 | ≥ 5 且覆盖 required |
| `motions` | 姿态预设：呼吸幅度/头倾/摇摆/周期 | ≥ 3 且覆盖 required |
| `lipsync` | A/I/U/E/O 开口度 | 5 元音齐备 |
| `voice` | TTS 参数：lang / pitch / rate | pitch 有角色差异 |
| `lines` | 台词库：按情绪分组 | ≥ 6 组、≥ 30 条 |
| `relations` | 关系锚点（谁对谁、什么张力） | ≥ 1 条 |

## 换成真实模型（授权资产）

1. 把授权 Live2D 的差分 PNG（身体 / 眼开闭 / 口型 A-I-U-E-O / 眉）按 `layers[].id` 同名放入 `characters/<id>/`；
2. 把 `shapes` 换成 `<image>` 引用（`{"t":"image","href":"...","width":...,"height":...}`），`rig` 指向的 `n` 名字保持不变；
3. 驱动逻辑不用改——分层原理与 Live2D 一致，只是形变网格换成图层位移。

**授权资产不要提交进公开站**：公开站的 `wb-local/scripts/sanitize.mjs` DENY 列表负责隔离，新增目录需同步登记。

## 接入主页面

`tsukuyomi.html` 的 2D Live 展台目前是内联的「月读酱」。接入本子系统的方式：

```html
<script src="./tsukuyomi/lib/layered-stage.js"></script>
<script src="./tsukuyomi/lib/dialog-engine.js"></script>
<svg id="l2dSvg" viewBox="0 0 300 360"></svg>
<script>
  fetch('./tsukuyomi/characters/yachiyo.json').then(r=>r.json()).then(function(ch){
    var stage = TSUKUYOMI.createStage(document.querySelector('#l2dSvg'), ch);
    var dlg = TSUKUYOMI.createDialog({ stages:{ yachiyo:stage }, chars:{ yachiyo:ch } });
    dlg.respond('yachiyo', '你好');
  });
</script>
```

## 巡检与自主迭代

引擎在 `wb-local/scripts/tsukuyomi-iter/`：

```powershell
# 单轮：扫描 → 评分 → 报告 → 缺口队列
node <本地路径>

# 单轮 + 自主迭代（有 P0/P1 缺口时调 dsh headless 执行修复）
pwsh <本地路径>
```

计划任务名 `Tsukuyomi2DLiveIter`，每小时一轮；报告落 `reports/`，状态与趋势落 `state/state.json`。

## 许可

MIT（见 `LICENSE`）。角色名与作品设定属于原权利方，本目录只包含自制表达。
