# 素材来源与许可 · 小鲸鲸立绘

本目录的 `sprites/*.webp` 与 `icon.png`（由 `greet.webp` 缩放生成）来自第三方开源项目 **dsh-whale-musume（鲸鱼娘）**：

- 项目：https://github.com/Sutera-Diffusus/dsh-whale-musume
- 版本：2.5.0
- 许可：MIT License，Copyright (c) 2026 Sutera-Diffusus

```
MIT License

Copyright (c) 2026 Sutera-Diffusus

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## 本目录做了什么

原项目内置 92 张 512×512 立绘，这里只挑了 8 张做常驻桌宠用，未做任何改画：

| 文件 | 原文件名 | 用途 |
|------|----------|------|
| `sprites/idle-cute.webp` | dsh-whale-state-idle-cute.webp | 默认待机 |
| `sprites/greet.webp` | dsh-whale-state-greet.webp | 打开时打招呼 |
| `sprites/sleep.webp` | dsh-whale-state-sleep.webp | 静置打瞌睡 |
| `sprites/react-head.webp` | dsh-whale-state-react-head.webp | 点击：摸头 |
| `sprites/react-belly.webp` | dsh-whale-state-react-belly.webp | 点击：戳肚子 |
| `sprites/react-tail.webp` | dsh-whale-state-react-tail.webp | 点击：拽尾巴 |
| `sprites/blush.webp` | dsh-whale-state-blush.webp | 点击：害羞 |
| `sprites/wink.webp` | dsh-whale-state-wink.webp | 点击：眨眼 |
| `icon.png` | 由 greet.webp 缩放到 96×96 | 角色栏卡片图标 |

引擎 `xiaojingjing-core.js` 与本目录 CSS 是本工作台自己写的，没有复用原插件的代码
（原插件依赖 DSH 宿主的结构化标记来驱动姿势；这里只做「静置→瞌睡、点击→反应」的轻量状态机）。

## 想加更多姿势

原插件 92 张立绘（成长 / 游戏 / 天气 / 节日 / 梗表情）都在：

```
<本地路径>\
```

复制进 `sprites/` 后，在 `xiaojingjing-core.js` 的 `SPRITE` 里加一行即可
（`REACTIONS` 里加 key 就会进点击轮换）。
