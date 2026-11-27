# 环境安装说明

做 B-roll 需要三样东西。它们都是免费的，装一次以后一直能用。

| 要装的 | 用来做什么 | 怎么确认装好了 |
|---|---|---|
| **Node.js**（18 或更新） | 运行渲染脚本 | `node -v` 显示 v18 以上 |
| **ffmpeg** | 把一帧帧画面合成视频、配上音效 | `ffmpeg -version` 有输出 |
| **Playwright + Chromium** | 在后台打开动画网页、一帧一帧截图 | 检查脚本里显示 ✅ |

> 给 AI 的提示：用户大多不会写代码。每一步都**由你来运行命令**，用户只需要在弹出的安装窗口里点「继续」或输入开机密码。每装好一样就重新跑一次检查脚本，用大白话告诉用户进展。安装系统软件（Node.js、ffmpeg、Homebrew）之前，先告诉用户要装什么、为什么，得到同意再装。

---

## 第 1 步：先跑检查脚本

在 B-roll 项目文件夹里运行：

```
node scripts/check-env.mjs
```

它会逐项打勾，缺什么就在最后列出「还差几步」，照着做就行。

**如果连 `node` 命令都没有**（提示 `command not found` 或「不是内部或外部命令」），说明还没装 Node.js，先看下面第 2 步。

## 第 2 步：装 Node.js

- **Mac / Windows**：打开 https://nodejs.org ，下载 **LTS** 版的安装包，双击一路「继续」。装完**关掉终端重新打开**，再运行 `node -v`。
- Mac 上也可以用 Homebrew：`brew install node`。
- Windows 上也可以用：`winget install OpenJS.NodeJS.LTS`。

npm 会跟着 Node.js 一起装好，不用单独装。

## 第 3 步：装 ffmpeg

- **Mac**：
  1. 先看有没有 Homebrew：运行 `brew -v`。
  2. 没有的话按 https://brew.sh 首页那一行命令装（需要输入开机密码，屏幕上不显示密码是正常的）。
  3. 运行 `brew install ffmpeg`。
- **Windows**：运行 `winget install Gyan.FFmpeg`，装完关掉终端重新打开。
- **Linux**：`sudo apt install ffmpeg`（或你系统的包管理器）。

装完运行 `ffmpeg -version` 确认。如果 ffmpeg 装在了不常见的位置，可以设置环境变量 `FFMPEG=/完整路径/ffmpeg`，脚本会用它。

## 第 4 步：装 Playwright 和浏览器

在 B-roll 项目文件夹里（有 `package.json` 的那个）运行：

```
npm install
npx playwright install chromium
```

- 第一条装 Playwright 本身，几秒钟。
- 第二条下载它用的 Chromium 浏览器，约 150MB，网速慢时要几分钟。
- 如果下载很慢或失败：
  - 检查脚本会**自动尝试用电脑上已有的 Google Chrome 或 Microsoft Edge**，装了其中一个通常就能直接用，不用再下载。
  - 也可以换个网络环境再试，或者设置镜像：`PLAYWRIGHT_DOWNLOAD_HOST=<镜像地址> npx playwright install chromium`。

## 第 5 步：再跑一次检查

```
node scripts/check-env.mjs
```

看到「🎉 全部就绪」就可以开始了。

---

## 检查脚本会说什么

全部装好时：

```
✅ Node.js：已安装 v22.11.0（用来运行渲染脚本）
✅ npm：可以用 v10.9.0（用来安装 Playwright）
✅ ffmpeg：已安装（ffmpeg version 7.1），支持 H.264
✅ B-roll 项目文件夹：找到了（/Users/你/my-broll）
✅ Playwright：已安装（playwright）
✅ Chromium 浏览器：可以用（Playwright 自带的 Chromium），能渲染画面和音效

🎉 全部就绪，可以开始做 B-roll 了！
```

缺东西时（举例：还没装 ffmpeg 和 Playwright）：

```
✅ Node.js：已安装 v22.11.0（用来运行渲染脚本）
✅ npm：可以用 v10.9.0（用来安装 Playwright）
❌ ffmpeg：没找到（用来把一帧帧画面合成视频、加上音效）
✅ B-roll 项目文件夹：找到了（/Users/你/my-broll）
❌ Playwright：没装（用来在后台打开动画网页、一帧一帧截图）

还差几步 👇（可以直接把这段话发给 AI，让它帮你一步步装）
  1. 装 ffmpeg：有 Homebrew 的话运行 brew install ffmpeg（没有 Homebrew 就先按 https://brew.sh 装好它）
  2. 在项目文件夹里运行：npm install
  3. 再运行：npx playwright install chromium（下载浏览器，约 150MB，需要几分钟）

装完后再运行一次：node scripts/check-env.mjs
```

## 常见问题

| 现象 | 原因和办法 |
|---|---|
| `node: command not found` | 没装 Node.js，或装完没重开终端。见第 2 步 |
| `npm install` 之后还是说没装 Playwright | 不在项目文件夹里运行。先 `cd` 到有 `package.json` 的文件夹 |
| `npm install` 什么都没装（显示 up to date） | 电脑设了 `NODE_ENV=production` 之类的变量。运行 `npm install playwright` 直接装 |
| 浏览器打不开 | 运行 `npx playwright install chromium`；或者装一个 Google Chrome |
| ffmpeg 不支持 H.264 | 装的是精简版。Mac 用 `brew install ffmpeg`，Windows 用 `winget install Gyan.FFmpeg` |
| 渲染时报「片段代码出错」 | 片段 html 里的代码有错，报错信息里有行号。交给 AI 修 |
| 中文显示成方块 | 引擎的字体文件没复制全。重新运行 `init-project.mjs <项目文件夹> --update` |
