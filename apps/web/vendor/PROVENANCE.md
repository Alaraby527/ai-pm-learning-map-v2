# vendor / 外部来源登记

本文件按 `AGENTS.md` 的「vendored 资源」一节登记所有**非本仓库手写**的前端来源。
规则：运行时零 npm、零构建、零 CDN；产物进仓库，工具链不进仓库。

---

## 当前在用的来源

### 1. Tailwind CSS v4（编译期工具链，不进仓库）

| 项 | 值 |
| --- | --- |
| 包名 | `tailwindcss` + `@tailwindcss/cli` |
| 版本 | 4.3.5 |
| 许可证 | MIT |
| 原始 URL | `https://registry.npmmirror.com/`（`npm install -D tailwindcss@4 @tailwindcss/cli@4`），上游仓库 `https://github.com/tailwindlabs/tailwindcss` |
| 取用方式 | **只在改页面时编译一次**。工具链装在 `.run/build/node_modules`（被 `.gitignore` 挡住，**不提交**）；输入是 `apps/web/tailwind.src.css`，产物是 `apps/web/tailwind.css` |
| 编译命令 | `.run/build/node_modules/.bin/tailwindcss -i "$PWD/apps/web/tailwind.src.css" -o "$PWD/apps/web/tailwind.css" --minify` |
| 是否修改 | 否（只用它编译，未改其源码） |

**编译期需要 `apps/web/node_modules` 这个软链接**：Tailwind v4 的 CLI 会以输入文件所在目录为基准解析 `@import "tailwindcss"`，而 node_modules 在 `.run/build/` 下。软链接由
`ln -sfn "$PWD/.run/build/node_modules" apps/web/node_modules` 建立，`.gitignore` 里写的是 `node_modules`（不带斜杠）所以软链接也会被忽略。

**为什么加它**：用户明确要求走「Tailwind 预编译一次 + 直接复制开源组件源码」这条路线
（原话：「走 "Tailwind 预编译一次 + 直接复制开源组件源码" 这条路」）。它解决的是「手写 CSS 造不出好看的界面」——
按需生成 + 设计尺度由工具保证，运行时仍然只是一个 34 KB 的静态 CSS 文件。

### 2. HyperUI（被复制的组件源码）

| 项 | 值 |
| --- | --- |
| 名称 | HyperUI |
| 版本 | `hyperui-main` 快照（无版本号，取自 GitHub 默认分支） |
| 许可证 | **MIT**（`LICENSE` 首行 `MIT License`，第二行 `Copyright (c) Mark Mead`） |
| 原始 URL | `https://github.com/markmead/hyperui`（本机快照在 `/tmp/sr/x/hyperui/hyperui-main/`） |
| 取用方式 | **复制 markup**（HTML 片段）进 `apps/web/*.html`，再把颜色换成 `tailwind.src.css` 里 `@theme` 定义的 token；**不复制它的 `/component.css`**（那个文件首行有 `@import "https://fonts.googleapis.com/..."`，属于禁止的运行时 CDN 引用） |
| 是否修改 | 是。改动三类：①颜色类换成我们的 token（如 `border-black` → `border-ink`）；②圆角去掉（`rounded-lg` → 不写，保持 Datawhale 的 0 圆角）；③阴影从 `shadow-[4px_4px_0_0] shadow-black` 换成 `shadow-hard` / `shadow-hard-sm` 两个语义化的 token |

**具体抄了哪些**：导航条结构（品牌 + 右侧导航，当前页靠 `aria-[current=page]:` 变体着色）、
首屏区块（kicker 大写小字 + 大标题 + 说明）、统计块（`application/stats` 的「方形描边 + 硬阴影」写法）、
标签徽章（`application/badges`）、表格容器（`application/tables` 的 `overflow-x-auto` + `divide-*` 用法）、
空状态与加载指示（`application/empty-states`）、以及 `neobrutalism/cards` 的硬阴影卡片手感。

### 3. 设计 token 的来源（不复制文件，只借鉴取值）

| 来源 | 许可证 | 取用方式 |
| --- | --- | --- |
| Datawhale 官网 [datawhale.cn](https://www.datawhale.cn/) | 站点闭源，**只借鉴取值不复制文件** | `@theme` 里的藏青 `#0a123d`、蓝 `#0055ff`、明黄 `#ffc53d`、底 `#eef4ff`、描边 `#c6d3ee` 等取自其线上 CSS 的真实变量值；「0 圆角 + 2px 描边 + 零模糊硬阴影」的卡片哲学同源 |
| 观猹 [watcha.cn](https://watcha.cn/) | 站点闭源，**只借鉴取值不复制文件** | 同色描边状态标签的写法（描边与文字同色）、胶囊/方角由主题变量统一控制的思路、`cubic-bezier(.4,0,.2,1)` 缓动 |

> 这两家的页面与 CSS 都是**闭源站点**，因此登记为「只借鉴取值」，没有任何文件或代码片段从它们复制进本仓库。

---

## 已放弃的来源（保留记录，文件已删除）

### daisyUI 5.8.3（MIT）

一度 vendor 过 `apps/web/vendor/daisyui/{daisyui.css,themes.css,LICENSE}`（1,182,428 + 38,344 + 1,071 字节，
逐字节原样、无修改），并据此重写过四个页面。**2026-12-08 放弃，三个文件已删除。**
原因：用户选择走 Tailwind 预编译路线，并要求「直接复制开源组件源码」而不是套用整套组件库。
daisyUI 的价值（真组件类名 + 35 套主题）在预编译路线下不再需要，留着 1.2 MB 死文件只会污染仓库。

### 评估过但没有采用的（结论与实测数据）

| 来源 | 许可证 | 实测 | 为什么不用 |
| --- | --- | --- | --- |
| `@radix-ui/themes` 3.3.0 | MIT | `styles.css` 812,667 B，`@import` 0 次 | 需要 `class="radix-themes"` 容器 + `rt-*` 组合类，与「直接抄 markup」的路线相冲 |
| `@tabler/core` 1.8.1 | MIT | `dist/css/tabler.min.css` 765,311 B，`@font-face` 0 次 | 是完整 Bootstrap 味框架，会覆盖自己的构图 |
| Vant 4.10.2 | MIT | `lib/index.css` 199,570 B，含 1 处 `url(//at.alicdn.com/...)` 图标字体 | 移动端库；且 Datawhale 的课程卡是手写的，**照 Vant 抄 ≠ 照 Datawhale 抄** |
| PrimeVue 4.5.5 | MIT | 整包 1,381 个文件里 `.css` 数量为 **0**（运行时注入） | 没有可 vendor 的静态 CSS |
| Ant Design 5 | MIT | `dist/` 里只有 `reset.css` 3,713 B | 组件样式是 CSS-in-JS 哈希类名，静态页面写不出来 |
| Element Plus 2.8.8 | MIT | `dist/index.css` 327,736 B（可用） | 与 Tailwind 路线重复；仅在 Tailwind 方案失败时才回头考虑 |
| Layui | MIT | `dist/css/layui.css` 131,764 B（可用） | 同上 |
| `roadmap.sh` / `developer-roadmap` | 仓库自定义「仅限个人使用」 | 仓库里没有渲染器源码 | 许可不允许，且抄不到实现 |
| Exercism `website` | **AGPL-3.0** | concept-map 组件与 CSS 可读 | 传染性许可，只参考不抄 |

---

## 维护约定

1. 任何新的外部来源，**先问用户**，再登记到本文件，再落进仓库。
2. 只允许 MIT / Apache-2.0 / CC0 之类允许免费商用的许可；付费与限制商用的（Tailwind Plus、Framer 付费模板）一律不用。
3. 运行时不得出现 CDN 引用。**复制 markup 时逐个检查里面有没有外链**（HyperUI 的示例页面就带过一个 Google Fonts 的 `@import`）。
4. 改了 `apps/web/*.html` 或 `apps/web/*.js` 的类名之后，必须重新编译一次 `tailwind.css`，否则新类名不会出现在产物里。
