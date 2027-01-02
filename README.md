<div align="center">

<img src="docs/logo.svg" width="96" height="96" alt="BiliKino Logo" />

# BiliKino · 哔哩映社

**基于 Rust + Tauri v2 打造的原生 Windows 液态玻璃哔哩哔哩（B站）第三方桌面客户端**

*零广告 · 零推广 · 系统级亚克力透明玻璃 · 原生影院级播放体验*

[![Release](https://img.shields.io/github/v/release/LexianLix/BiliKino?style=flat-square&color=00aeec&label=最新版本)](https://github.com/LexianLix/BiliKino/releases/latest)
[![Platform](https://img.shields.io/badge/Platform-Windows%2010%20%2F%2011%20x64-0078d4?style=flat-square&logo=windows)](https://github.com/LexianLix/BiliKino/releases)
[![Tech](https://img.shields.io/badge/Built%20with-Rust%20%2B%20Tauri%20v2%20%2B%20React%2019-f74c00?style=flat-square&logo=rust)](https://tauri.app/)
[![License](https://img.shields.io/github/license/LexianLix/BiliKino?style=flat-square&color=34d399)](LICENSE)

[实机预览](#-实机界面预览) · [下载安装](#-下载与安装) · [核心亮点](#-核心特性) · [与官方端对比](#-为什么选择-bilikino) · [快捷键一览](#%EF%B8%8F-快捷键一览) · [本地构建](#-本地开发与构建)

</div>

---

## ✨ 项目简介

**BiliKino（哔哩映社）** 是一款专为 Windows 桌面用户设计的第三方哔哩哔哩客户端。  
我们厌倦了网页端层层叠叠的广告弹窗与臃肿布局，也不想忍受 Electron 套壳客户端动辄数百 MB 的内存开销——于是用 **Rust 后端引擎 + Tauri v2 + 原生 Windows 11 亚克力/云母透底材质**，重新做了一款真正像现代苹果液态玻璃（Liquid Glass）一样清透、克制、顺手的桌面看片工具。

> 无论你是 **下饭刷推荐、深度追番、听歌助眠、看赛事多屏直播、还是刷长视频学习做笔记**，BiliKino 都力求做到开箱即用、零打扰、丝滑流畅。

---

## 📸 实机界面预览

> 以下均为 **Windows 11 原生亚克力透底 + BiliKino** 实机运行截屏（无后期 P 图）。

### 首页推荐 · 底部悬浮液态玻璃导航岛 & 大 R 角视频墙
<img src="docs/preview-home.jpg" alt="BiliKino 首页推荐与底部悬浮液态玻璃导航岛" width="100%" />

### 影院播放器 · 高能弹幕热力波 · 离线缓存 · 截 GIF · 同屏图文笔记
<img src="docs/preview-player.jpg" alt="BiliKino 影院级播放器与全套功能胶囊" width="100%" />

| 左侧悬浮玻璃竖岛 · 直播全分区与多屏同看 | 番剧周更时间表 · 大 R 角光晕头图与底部悬浮岛 |
| :---: | :---: |
| <img src="docs/preview-live-left.jpg" alt="BiliKino 左侧悬浮玻璃竖岛与直播全分区" width="100%" /> | <img src="docs/preview-bangumi.jpg" alt="BiliKino 番剧周更时间表与悬浮导航岛" width="100%" /> |

---

## 🎯 为什么选择 BiliKino

| 体验维度 | B站网页版 | B站官方 PC 客户端 | **BiliKino v1.5.0** |
| :--- | :---: | :---: | :---: |
| 界面纯净度（无广告 / 无推广 / 无活动浮窗） | ❌ | ❌ | ✅ 彻底纯净，支持专注模式 + 内容提纯引擎 |
| 无痕幽灵观影（防污染推荐算法） | ❌ | ❌ | ✅ 顶栏一键幽灵模式，前后端双重零上报 |
| 防 AI 营销号提纯 & 首页「换一换」回溯 | ❌ | ❌ | ✅ 赞播比/充电专属/短切片过滤 + 15 批历史回溯 |
| 收藏夹防失效本地快照（灰烬捞尸 + 跨夹搜） | ❌ | ❌ | ✅ 自动留存原貌快照、一键全量备份与 CSV/JSON 导出 |
| 评论区阿瓦隆防吞评自检 & AI 结合热评避雷 | ❌ | ❌ | ✅ 无 Cookie 游客态自检 + 树状楼中楼 + 热评避雷总评 |
| 悬浮液态玻璃导航岛 + 独立分栏设置中心 | ❌ | ❌ | ✅ 底部/左侧悬浮岛 + 7 分栏商业级设置中心 + 崩溃自救 |
| 安装包体积 & 内存占用 | 依赖浏览器标签 | 偏重（Electron） | ✅ **安装包 ~5 MB**，按需拆包秒开 |
| 官方智能防挡人像弹幕（原生 WebMask） | 网页支持 | 支持 | ✅ Rust 分段懒加载解码 + 零开销硬件遮罩 |
| 一键联动 `mpv` / `PotPlayer`（带流 + `.ass` 弹幕） | ❌ | ❌ | ✅ 自动检测外置播放器，满血 4K + Anime4K |
| AI 深度看片问答助手（支持 DeepSeek / 本地 Ollama） | 仅固定摘要 | 仅固定摘要 | ✅ 结合字幕随时提问 + 时间戳一键空降 |
| 评论区搜关键词（一键找课代表 / BGM） | ❌ | ❌ | ✅ 实时检索主评 + 楼中楼 + 一键筛选胶囊 |
| 自动剔除 PCDN + 卡顿无感切高速 CDN | ❌ | ❌ | ✅ Rust 代理全自动优选并超时无感故障切换 |
| 直播无损录播 & 30 秒时光回溯高光 | ❌ | ❌ | ✅ 原生流直录 + 一键保存刚才 30s 直贴剪贴板 |
| 实时双语对照字幕（生肉救星） | ❌ | ❌ | ✅ 中英/中日双语同屏翻译 + 本地磁盘缓存 |
| 系统级全局老板键 & 媒体切歌热键 | ❌ | ❌ | ✅ 任意窗口 `Alt+Q` 秒隐身静音 + 全局切歌 |
| 分P/合集/追番一键批量离线缓存队列 | ❌ | 加密专有格式 | ✅ 多集后台批量队列 + 无损 MP4 + 离线弹幕 |
| 应用内一键静默下载升级（支持国内加速镜像） | — | 自动更新 | ✅ 内置进度条下载校验 + 自动拉起升级 |

---

## 🚀 核心特性

### 1. 悬浮导航岛 · 全站大 R 角 · 苹果级液态玻璃 2.0
- **真正悬空漂浮的液态玻璃导航岛**：彻底解放顶部空间，主导航升级为悬浮液态玻璃岛，支持一键切换 **底部悬浮岛**（向下浏览自动收拢、贴底/上滑弹性浮出）与 **左侧悬浮玻璃竖岛**（macOS / Arc 风格纯图标 + 液态气泡提示）。
- **全站同心「大 R 角」与光学折射**：封面卡片统一 `20px` 大 R 角、影院视窗 `24px`、弹窗与容器 `28px`；集成 SVG 边缘光学折射滤镜（`feDisplacementMap`）、光标跟随菲涅尔镜面高光与边缘渐进虚化遮罩。
- **Windows 原生透底 + 6 套一键皮肤**：调用 `window-vibrancy` 开启系统级 **Acrylic 亚克力** 与 **Mica Alt 云母材质**，支持 `冰川透明 / 云母通透 / 暗夜影院 / 晴空微光 / 樱落物语` 及 **自定义图片 / MP4 动态循环壁纸**。
- **播放页流光溢彩（Ambient Glow）& 一键关灯**：实时采样视频画面边缘主色调投射柔和光晕；按 `L` 键或点击「关灯」即刻暗化四周专注观影。

### 2. 影院级播放与高阶创作/学习工具箱
- **满血画质 + 防 PCDN 优选 + GPU 实时锐化增强**：原生支持 1080P60 / 4K / HDR DASH 流，Rust 自动剔除限速 PCDN 节点，支持切换 `H.264 / HEVC / AV1` 编码器；新增 **GPU 实时超分锐化**（老番清晰化）及亮度/对比度/饱和度独立调节；按 `I` 键查看 `Stats for Nerds`。
- **5 段可视化音频均衡器（EQ）+ 300% 响度增益**：内置 5 段参数 EQ（`60Hz`–`12kHz` + `影院重低音 / 演唱会现场 / 人声清晰 / 深夜护耳` 预设）与 WebAudio `100%–300%` 防爆音音量放大，影院播放器与全屏音乐房同步生效。
- **追番 & 合集智能跳过片头片尾（OP / ED）**：支持按番剧、UP 主合集或单视频独立记忆片头与片尾跳过秒数（「设为当前秒」一键采样），配合 SponsorBlock 自动跳过恰饭段，长剧集全程免动手。
- **名场面一键截 GIF / 剪片段（直贴微信 QQ）**：播放器内置零依赖 GIF89a 动图编码器与片段录制，框选 A–B 时间点导出后**自动复制到 Windows 文件剪贴板**，直接 `Ctrl+V` 发群。
- **同屏「图文时间戳笔记」+ Markdown 导出**：按 `N` 键一键截取当前画面与精确时间戳记录学习/复盘批注，点击时间戳瞬间空降，支持一键导出带截图与时间回链的 **Markdown（适配 Obsidian / Notion / 语雀）**。
- **真正的「离线缓存片库」**：一键打包高清音视频 + 全量弹幕 + 字幕到本地片库，检测到 FFmpeg 自动**无损秒合流标准 MP4**（无 FFmpeg 自动双轨同步播放），支持 Range 随机拖拽，高铁或断网也能带弹幕丝滑看片。
- **120Hz 防重叠弹幕 + 免费官方 AI 省流 + 完整评论互动**：Protobuf 分段弹幕 + 悬停冻结复制/屏蔽；零配置拉取 B 站官方 AI 视频结论与分段落空降；支持电影台词拼长图、外挂 `.srt/.vtt/.ass` 字幕拖拽、评论区时间戳空降与神图一键复制。

### 3. 桌面端多任务效率神器
- **多标签后台打开 + 独立置顶透明玻璃小窗**：任意视频卡片 **鼠标中键 / `Ctrl+点击`** 即可后台多开标签（顶部悬浮标签条瞬切）；任意视频或直播间均可一键拆出为**独立系统级置顶无边框透明小窗**（带透明度滑块与弹幕），边工作边看自由多开。
- **特别关心 UP 主推送雷达**：给喜欢的 UP 主或主播点亮「特别关心」，Rust 后台低功耗守望，开播或发新稿时弹出 **Windows 原生系统桌面通知** 与应用内一键空降卡片。
- **推荐流 & 动态流纯净屏蔽雷达**：右键卡片一键永久拉黑 UP 主或屏蔽标题关键词；支持最低播放量过滤、隐藏短视频以及自动过滤动态流里的互动抽奖与带货广告。
- **专属液态玻璃音乐房 + 下饭盲盒 + 待播队列**：任意收藏夹一键变身 Apple Music 风格全屏音乐房（滚动歌词 + 5 段 EQ + 助眠定时）；首页「下饭盲盒」与点菜式待播队列解决选择困难。
- **直播全分区 + 2–4 屏多屏同看 & 内置版本更新检测**：9 大分区、实时 WebSocket 纯净弹幕、2–4 屏同看（悬停自动切音）；`Ctrl+K` 全局命令面板、多账号免扫码秒切、配置 JSON 备份恢复，以及内置 GitHub Release 更新检测（支持国内镜像加速）。

---

## 📦 下载与安装

前往 [**Releases 页面**](https://github.com/LexianLix/BiliKino/releases/latest) 下载适合你的版本（支持 Windows 10 / Windows 11 64 位，系统自带 WebView2 运行时即可开箱使用）：

1. **安装版（推荐）**：下载 `BiliKino_1.3.0_x64-setup.exe`，双击一键安装，自动创建桌面快捷方式与开始菜单入口。
2. **绿色便携版**：下载 `BiliKino-v1.3.0-windows-x64-portable.zip`，解压后直接运行 `BiliKino.exe`，不写注册表。

### SHA256 完整性校验（可选）

每个正式版本均附带 `SHA256SUMS.txt`，可在 PowerShell 中核对文件哈希值：

```powershell
Get-FileHash .\BiliKino_1.3.0_x64-setup.exe -Algorithm SHA256
```

> **隐私与安全说明**：扫码登录产生的 Cookie 与本地设置仅加密/持久化存储在你本机 `%APPDATA%\BiliKino\state.json`，应用直连 B 站官方接口，**绝不经过任何第三方中转服务器**，且导出配置备份时自动剔除所有登录 Cookie。

---

## ⌨️ 快捷键一览

| 快捷键 | 功能说明 |
| :--- | :--- |
| `Ctrl + K` | 呼出全局液态玻璃命令面板 |
| `Space` | 播放 / 暂停（视频与直播通用） |
| `←` / `→` | 快退 / 快进 5 秒（长按 `→` 触发 3.0× 临时倍速快进） |
| `↑` / `↓` | 增大 / 减小音量 |
| `F` / 双击画面 | 切换原生全屏播放 |
| `W` | 切换无边宽屏影院模式 |
| `L` | 播放页一键关灯 / 开灯 |
| `D` | 开启 / 关闭弹幕 |
| `M` | 静音 / 取消静音 |
| `N` | 截取当前视频画面并记录图文时间戳笔记 |
| `I` | 显示 / 隐藏 `Stats for Nerds` 实时码流与 CDN 信息 |
| `B` | 记录当前时间点视频书签 |
| `S` / `Shift + S` | 净帧截图到剪贴板 / 生成带台词剧照卡 |
| `,` / `.` | 逐帧后退 / 前进 1 帧 |
| `[` / `]` | 设置或清除 A-B 区间复读 |
| 鼠标侧键（后退） | 返回上一视图 |
| 鼠标中键 / `Ctrl+点击` 卡片 | 在后台多开新视频标签 |

---

## 🛠 技术架构

- **桌面壳与系统集成**：[Tauri v2](https://tauri.app/) + `window-vibrancy`（Windows 11 原生 Acrylic / Mica）+ 原生系统托盘 + SMTC 媒体键联动
- **Rust 原生后端引擎**（`src-tauri`）：
  - `axum` 本地高速媒体代理（内置 42MB LRU 内存图片缓存 + DASH MPD 动态合成 + HLS 直播流重写 + CORS 透传）
  - 原生 WBI 签名、Protobuf 分段弹幕解码器、`tokio-tungstenite` 实时直播弹幕 WebSocket（Zlib / Brotli 解压）
  - 并发流式下载器与实时进度事件推送
- **现代前端界面**（`src`）：React 19 + TypeScript + Tailwind CSS v4 + Motion + Sonner + 动态懒加载 `dashjs` / `hls.js` + WebAudio DSP 引擎

---

## 💻 本地开发与构建

### 环境要求
- [Node.js](https://nodejs.org/) >= 20
- [Rust](https://www.rust-lang.org/) >= 1.80（Windows MSVC 工具链）
- Windows 10 / 11 WebView2 Runtime（Win11 默认内置）

### 运行与编译

```bash
# 1. 克隆仓库
git clone https://github.com/LexianLix/BiliKino.git
cd BiliKino

# 2. 安装前端依赖
npm install

# 3. 启动本地开发模式（热重载）
npm run tauri dev

# 4. 运行 Rust 单元测试与 Clippy 严格检查
cd src-tauri
cargo clippy --all-targets -- -D warnings
cargo test

# 5. 构建 Windows 正式发行版（生成安装包与可执行文件）
cd ..
npm run tauri build
```

---

## 📄 免责声明与开源协议

- 本项目为开源技术学习与桌面端交互探索作品，与哔哩哔哩（Bilibili / 上海宽娱数码科技有限公司）无任何官方关联。
- 所有视频、番剧、直播、弹幕、评论与用户数据均来自用户本机直连哔哩哔哩官方公开接口，内容版权归原作者与哔哩哔哩平台所有。请勿将本项目用于任何商业用途或违反平台服务条款的行为。
- 本项目基于 [MIT License](LICENSE) 开源。如果 BiliKino 让你在电脑上刷 B 站的体验变爽了，欢迎点一颗 **Star ⭐** 支持！
