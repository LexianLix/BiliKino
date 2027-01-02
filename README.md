<div align="center">

<img src="docs/logo.svg" width="92" height="92" alt="BiliKino Logo" />

# BiliKino · 哔哩映社

**基于 Rust + Tauri v2 打造的原生 Windows 液态玻璃哔哩哔哩（B站）桌面客户端**

*零广告 · 防 PCDN · 三层光学液态玻璃 · 无痕观影 · 防 AI 提纯 · 收藏夹防失效捞尸*

[![Release](https://img.shields.io/github/v/release/LexianLix/BiliKino?style=flat-square&color=111318&labelColor=262a33&label=最新版本)](https://github.com/LexianLix/BiliKino/releases/latest)
[![Downloads](https://img.shields.io/github/downloads/LexianLix/BiliKino/total?style=flat-square&color=111318&labelColor=262a33&label=累计下载)](https://github.com/LexianLix/BiliKino/releases)
[![CI](https://img.shields.io/github/actions/workflow/status/LexianLix/BiliKino/ci.yml?style=flat-square&labelColor=262a33&label=CI)](https://github.com/LexianLix/BiliKino/actions/workflows/ci.yml)
[![Platform](https://img.shields.io/badge/Windows-10%20%2F%2011%20x64-111318?style=flat-square&labelColor=262a33)](https://github.com/LexianLix/BiliKino/releases/latest)
[![Stack](https://img.shields.io/badge/Rust%20%2B%20Tauri%20v2-React%2019-111318?style=flat-square&labelColor=262a33)](https://tauri.app/)
[![License](https://img.shields.io/github/license/LexianLix/BiliKino?style=flat-square&color=111318&labelColor=262a33&label=License)](LICENSE)

[实机预览](#-实机界面预览) · [下载与升级](#-下载与升级) · [v1.5.1 核心特性](#-核心特性) · [与官方端对比](#-为什么选择-bilikino) · [快捷键一览](#-快捷键一览) · [本地构建](#-本地开发与构建) · [更新日志](CHANGELOG.md)

</div>

---

## 项目简介

**BiliKino（哔哩映社）** 是一款完全开源、永久免费的原生 Windows 哔哩哔哩第三方桌面客户端。

相比浏览器里层层叠叠的推广浮窗、PCDN 偷跑上传、首页 AI 流水线低质视频与收藏夹动辄变灰失效，也不同于动辄占用数百 MB 内存的 Electron 套壳客户端，BiliKino 采用 **Rust 原生后端引擎 + Tauri v2 + Windows 11 亚克力/云母透底材质**，将安装包压缩在 **~5 MB**，并围绕 2026 年 B 站高频痛点持续打磨了一套克制、通透、高效率的桌面看片工作台。

> 无论你是 **日常刷推荐、深度追番、长课程做笔记、听歌助眠、还是赛事多屏看直播**，BiliKino 均直连 B 站官方接口，开箱即用、零广告、零第三方中转。

---

## 📸 实机界面预览

> 以下为 **Windows 11 原生亚克力透底 + BiliKino** 实机运行截屏（点击可放大查看）。

### 首页推荐 · 顶部悬浮液态玻璃胶囊 & 大 R 角视频墙
<img src="docs/preview-home.jpg" alt="BiliKino 首页推荐与悬浮液态玻璃界面" width="100%" />

### 影院播放器 · 高能弹幕热力波 · 离线缓存 · 截 GIF · 同屏图文笔记
<img src="docs/preview-player.jpg" alt="BiliKino 影院级播放器与全套功能胶囊" width="100%" />

| 左侧悬浮液态玻璃竖岛 · 直播全分区与多屏同看 | 番剧周更时间表 · 大 R 角光晕头图 |
| :---: | :---: |
| <img src="docs/preview-live-left.jpg" alt="BiliKino 左侧悬浮玻璃竖岛与直播全分区" width="100%" /> | <img src="docs/preview-bangumi.jpg" alt="BiliKino 番剧周更时间表" width="100%" /> |

---

## 🎯 为什么选择 BiliKino

| 体验维度 | B站网页版 | 官方 PC 客户端 | **BiliKino v1.5.1** |
| :--- | :---: | :---: | :---: |
| 纯净零广告（无推广 / 无活动弹窗 / 无直播带货卡片） | ❌ | ❌ | ✅ 彻底纯净，支持专注模式 + 内容提纯引擎 |
| 无痕幽灵观影（不上报播放历史与心跳，防污染算法） | ❌ | ❌ | ✅ 顶栏一键开启，前后端双重拦截零上报 |
| 防 AI 营销号提纯 + 首页「换一换」15 批历史回溯 | ❌ | ❌ | ✅ 赞播比 / 充电专属 / 短切片过滤 + 一键回看上一批 |
| 收藏夹防失效保险箱（灰烬捞尸 + 跨夹秒搜） | ❌ | ❌ | ✅ 自动留存标题封面快照、失效自动还原与 CSV/JSON 导出 |
| 评论区阿瓦隆防吞评自检 & AI 结合热评避雷 | ❌ | ❌ | ✅ 无 Cookie 游客态自检 + 树状楼中楼 + 热评避雷总评 |
| 视频多级返回栈（`C → B → A → 来源页`） | 浏览器后退 | ❌ | ✅ 顶栏 `<` / 鼠标侧键 / `Esc` 逐级回溯并续播上次秒数 |
| 三层光学液态玻璃（悬浮胶囊 + 高可读底雾） | ❌ | ❌ | ✅ 顶部悬浮胶囊 + 左侧/底边悬浮岛 + 93%–96% 磨砂浮层 |
| 安装包体积 & 内存占用 | 依赖浏览器标签 | 偏重（Electron） | ✅ **安装包仅 5.2 MB**，原生 Rust 后端 + 按需拆包 |
| 165Hz 满帧弹幕 + 官方智能防挡人像（WebMask） | 网页支持 | 支持 | ✅ 离屏精灵缓存画布 + Rust 分段懒加载硬件遮罩 |
| 自动屏蔽 PCDN / MCDN + 卡顿无感切高速 CDN | ❌ | ❌ | ✅ Rust 代理全自动优选，拒绝偷跑上传与伤 SSD |
| 一键联动 `mpv` / `PotPlayer`（带高码流 + `.ass` 弹幕） | ❌ | ❌ | ✅ 自动探测外置播放器，满血 4K + Anime4K |
| 离线缓存片库 + 批量队列 + 标准 MP4 无损合流 | ❌ | 加密专有格式 | ✅ 多集后台批量队列 + 本地弹幕字幕 + 断网秒播 |
| 直播无损录播 & 30 秒时光回溯高光 + 多屏同看 | ❌ | ❌ | ✅ 2–4 屏同看 + 原生流直录 + 存刚才 30s 直贴剪贴板 |
| 实时双语对照字幕（生肉救星）+ AI 看片问答 | 固定摘要 | 固定摘要 | ✅ 双语同屏翻译缓存 + 支持 DeepSeek / 本地 Ollama |
| 应用内无感原地覆盖升级（无需先卸载） | — | 自动更新 | ✅ 进度条下载校验 + 自动无感覆盖安装并刷新图标缓存 |

---

## 🚀 核心特性

### 1. 痛点终结引擎（v1.5 系列）
- **无痕幽灵观影模式（Ghost Mode）**：顶栏一键开关，前后端双重拦截播放进度与心跳上报、不写入本地历史与观影时光舱，临时查资料或看猎奇内容绝不污染首页推荐算法。
- **推荐流 & 搜索「内容提纯引擎」+ 首页「换一换」回溯**：
  - 首页推荐内置 **「← 上一批 / 下一批 →」** 历史栈（最多记住 15 批），彻底治好手滑刷新丢掉好视频的遗憾；下滑后顶栏右侧悬浮胶囊自动浮现单一刷新按钮（或按 `F5`），免滚回顶部一键换一批并平滑回顶。
  - 一键屏蔽 **充电专属/付费试看视频**、**<60 秒短切片**，并支持 **最低赞播比门槛**（专杀高播低赞的 AI 流水线营销号）、最低点赞/时长过滤，同时支持 **豁免已关注 UP 主** 防止误杀。
  - 搜索结果页新增 **「去切片重排」** 一键提纯，自动剔除短切片与重复标题搬运并按赞播比二次重排。
- **收藏夹「防失效保险箱（灰烬捞尸）」+ 跨夹秒搜**：
  - 日常浏览收藏夹时自动在本地静默留存标题、封面、UP 主与简介快照；一旦视频下架变灰，自动用快照还原原貌并标记 `快照已还原`。
  - 「片库 → 防失效快照」支持 **一键全量扫描备份全部收藏夹**、**跨收藏夹全局检索**、**多源元数据捞尸**、**一键全网搜补档** 以及 **UTF-8 BOM CSV / JSON 导出**。
- **评论区革命（阿瓦隆防吞评自检 + 树状楼中楼 + AI 结合热评避雷）**：
  - 发完评论即可点按 **「防吞评自检」**，后台使用无 Cookie 游客态视角（带 CDN 延迟二次复检）探测评论是全网可见还是疑似被阿瓦隆折叠；
  - 楼中楼升级为清爽 **树状连线结构**（高亮 `↳ @回复对象` 与单条直接回复），支持评论关键词屏蔽与关键词检索；
  - AI 助手新增 **「结合热评避雷 / 课代表总评」**，联合分析视频字幕与前排高赞评论，快速揪出软广、勘误与核心结论。
- **「稍后再看」智能状态筛选 & 长合集搜索与 4 种连播策略**：
  - 稍后再看支持按 **全部 / 未看 / 未看完 / 已看完** 与 **时长区间（<15分下饭 / 15–45分 / >45分深度）** 精准筛片；
  - 播放页长合集与多 P 新增 **即时标题搜索框** 及 **顺序 / 倒序 / 单集循环 / 播完当前合集即停** 四种连播策略。

### 2. 三层光学液态玻璃 UI & 丝滑桌面交互
- **悬浮液态玻璃胶囊 + 光学珍珠水晶透镜**：保留顶部全套独立悬浮液态玻璃胶囊与顶部渐进雾羽化，左侧默认采用 visionOS 风格 **悬浮大 R 角玻璃竖岛**（可一键切换为底边悬浮岛），所有选中态采用高光珍珠水晶透镜（`.lg-lens`），卡片统一 18px 大 R 角并带底缘轻暗角渐变。
- **三层光学清晰度分级（透明也绝不糊字）**：为 Windows 11 原生 Acrylic 亚克力与 Mica 云母模式设定安全可读底雾底线（浅色 `≥56%` / 深色 `≥64%`，支持自由调节），设置中心、提纯面板、右键菜单与弹窗采用 `93%–96%` 高纯磨砂玻璃与全定制黑白液态控件，彻底告别深色模式下的原生白色系统下拉框。
- **多级视频播放返回栈 & 多标签工作流**：
  - 视频内连续跳转相关推荐、合集分集、UP 主空间或 `#标签` 搜索后，点击左上角 `<`、按鼠标侧键或 `Esc` 均可逐级回退 `C → B → A → 来源页` 并精准续播离开时的秒数。
  - 任意视频卡片 **中键 / `Ctrl+点击`** 后台多开标签（支持 `Ctrl+Shift+T` 恢复误关标签与一键清空）；任意视频或直播间均可拆出为 **独立系统置顶透明玻璃小窗**。
- **7 分栏独立偏好设置中心 + 6 套换装皮肤**：整合外观与玻璃 / 播放与画质 / 弹幕与字幕 / 提纯与屏蔽 / 隐私与 AI / 系统与备份 / 诊断与更新 7 大分栏；支持自定义高清壁纸（自动压缩不拖慢配置）与播放页流光溢彩 / 一键关灯（`L`）。

### 3. 影院级播放 · 165Hz 精灵弹幕 · 创作与学习工具箱
- **满血画质 + 防 PCDN 优选 + 无感容灾切线**：原生支持 1080P60 / 4K / HDR DASH 流与 `H.264 / HEVC / AV1` 切换，Rust 代理自动剔除 PCDN/MCDN 并卡顿自动切换备用 CDN；内置 GPU 实时锐化、画质调色、5 段音频 EQ、`300%` 响度增益及 `Stats for Nerds`（`I`）。
- **165Hz 满帧精灵缓存弹幕引擎 + 官方 WebMask 智能防挡人像**：离屏精灵缓存零掉帧渲染，支持复读机智能聚合（`×N`）、防剧透过滤、悬停冻结复制/屏蔽；记住 CC/AI 字幕开关状态，支持 **AI 双语对照字幕** 与外挂 `.srt/.vtt/.ass` 拖拽。
- **SponsorBlock 多类别彩色进度条 + 玻璃撤回胶囊 + 累计省时**：彩色标注恰饭、自推、片头、片尾、催三连与高能空降点，跳过时弹出带「撤回」按钮的独立玻璃胶囊，累计省时永久记录在「观影时光舱」与设置中心。
- **学习与创作套件**：支持同屏 **图文时间戳笔记**（`N`）一键导出 Markdown（适配 Obsidian / Notion）、**零依赖截 GIF / 剪片段** 直贴微信 QQ、电影台词拼长图、追番/合集 **智能跳过 OP/ED**、一键联动 `mpv` / `PotPlayer` 与 **批量离线缓存队列**。

### 4. 直播多屏 · 液态玻璃音乐房 · 商业级底座
- **直播全分区 + 2–4 屏多屏同看 + 录播回溯**：支持实时弹幕断线指数退避自动重连、纯净去礼物聊天、2–4 屏同看、原生流无损录播与 **30 秒内存循环时光回溯**。
- **液态玻璃音乐房 & 伴听电台**：任意收藏夹或待播队列一键切入全屏音乐房（支持 5 段 EQ、助眠定时、系统托盘与全局媒体键切歌）。
- **特别关心雷达 & 稳定性护航**：低功耗守望特别关心 UP 主开播/发新稿并推送 Windows 桌面通知；内置单实例防多开、全局 `Alt+Q` 老板键隐身静音、`bilibili://` 协议接管、多账号免扫码秒切、全局防白屏崩溃自救界面（`AppErrorBoundary`）以及 **零隐私脱敏诊断报告导出**。

---

## 📦 下载与升级

前往 [**GitHub Releases 页面**](https://github.com/LexianLix/BiliKino/releases/latest) 获取最新版本（支持 Windows 10 / Windows 11 64 位，系统自带 WebView2 运行时即可开箱使用）：

1. **安装版（推荐）**：下载 `BiliKino_1.5.1_x64-setup.exe`，双击一键安装，自动创建桌面快捷方式与开始菜单入口，并自动刷新桌面图标缓存。
2. **绿色便携版**：下载 `BiliKino_1.5.1_x64-portable.zip`，解压后直接运行 `bilikino.exe`，免安装不写注册表。
3. **老用户应用内一键升级**：`v1.4.1` 及以上版本点击右上角「有新版」或进入「偏好设置 → 诊断与更新」即可原地无感覆盖升级（支持国内镜像加速，完整保留登录态与设置）。

### SHA-256 完整性校验

每个正式版本均附带 `SHA256SUMS.txt`，可在 PowerShell 中核对文件哈希：

```powershell
Get-FileHash .\BiliKino_1.5.1_x64-setup.exe -Algorithm SHA256
```

> **隐私与安全承诺**：扫码登录产生的 Cookie 与本地数据仅保存在本机 `%APPDATA%\BiliKino\state.json`，全程直连 B 站官方接口，**绝不经过任何第三方中转服务器**；导出的配置备份与故障诊断报告均自动剥离全部 Cookie 与 API Key。

---

## ⌨️ 快捷键一览

| 快捷键 | 功能说明 |
| :--- | :--- |
| `Ctrl + K` | 呼出全局液态玻璃命令面板 |
| `/` | 快速聚焦顶部搜索框（非输入状态下） |
| `F5` | 刷新当前页面（推荐页自动拉取新一批并平滑回顶） |
| `Ctrl + Shift + T` | 恢复最近关闭的视频标签页 |
| `Alt + Q`（可自定义） | 系统级全局老板键：任意窗口一键隐身并静音所有音视频 |
| `Esc` | 逐层退出关灯 / 弹窗 / 全屏，或按播放返回栈逐级回退 |
| 鼠标侧键（后退） | 多级返回上一视频 / UP 主空间 / 上一视图 |
| 鼠标中键 / `Ctrl + 点击` | 后台多开新视频标签页 |
| `Space` | 播放 / 暂停（视频与直播通用） |
| `←` / `→` | 快退 / 快进 5 秒（长按 `→` 触发 `3.0×` 临时倍速快进） |
| `↑` / `↓` | 增大 / 减小音量 |
| `F` / 双击画面 | 切换原生全屏播放 |
| `W` | 切换无边宽屏影院模式 |
| `L` | 播放页一键关灯 / 开灯 |
| `D` | 开启 / 关闭弹幕 |
| `M` | 静音 / 取消静音 |
| `N` | 截取当前画面并记录图文时间戳笔记 |
| `K` | 空降下一个高能弹幕峰值点 |
| `I` | 显示 / 隐藏 `Stats for Nerds` 实时码流与 CDN 信息 |
| `B` | 记录当前时间点视频书签 |
| `S` / `Shift + S` | 净帧截图到剪贴板 / 生成带台词剧照卡 |
| `,` / `.` | 逐帧后退 / 前进 1 帧 |
| `[` / `]` | 设置或清除 A–B 区间复读 |

---

## 🛠 技术架构

- **桌面壳与系统集成**：[Tauri v2](https://tauri.app/) + `tauri-plugin-single-instance`（单实例防多开）+ `window-vibrancy`（Win11 原生 Acrylic / Mica）+ 全局热键 + 原生托盘 + SMTC 媒体联动
- **Rust 原生后端引擎**（`src-tauri`）：
  - `axum` 本地高速代理（42MB LRU 内存图床缓存 + 防 PCDN 节点优选与容灾切线 + DASH MPD 动态合成 + HLS 直播流重写 + 离线 Range 服务）
  - 原生 WBI 签名、Protobuf 分段弹幕与 WebMask 解码器、`tokio-tungstenite` 直播弹幕 WebSocket（Zlib / Brotli 解压与断线自动重连）
  - `v150` 商业级模块：无痕模式双端拦截、收藏夹防失效本地快照与多源捞尸、无 Cookie 游客态阿瓦隆自检、SponsorBlock 省时统计、脱敏诊断导出
- **现代前端界面**（`src`）：React 19 + TypeScript + Tailwind CSS v4 + Motion + Sonner + 动态拆包 `dashjs` / `hls.js` + 165Hz 离屏精灵弹幕画布 + WebAudio DSP 引擎 + 全局 `AppErrorBoundary`
- **自动化工程**：GitHub Actions CI（`tsc` + `vite build` + `cargo clippy -D warnings` + `cargo test`）与手动触发发布流水线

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

# 4. 运行前端构建 + Rust Clippy 严格检查与单元测试
npm run build
cd src-tauri
cargo clippy --all-targets -- -D warnings
cargo test

# 5. 构建 Windows 正式发行版（生成 NSIS 安装包与可执行文件）
cd ..
npm run tauri build
```

---

## 📄 免责声明与开源协议

- 本项目为开源技术学习与桌面端交互探索作品，与哔哩哔哩（Bilibili / 上海宽娱数码科技有限公司）无任何官方关联。
- 所有视频、番剧、直播、弹幕、评论与用户数据均来自用户本机直连哔哩哔哩官方公开接口，内容版权归原作者与哔哩哔哩平台所有。请勿将本项目用于任何商业用途或违反平台服务条款的行为。
- 本项目基于 [MIT License](LICENSE) 开源，长期免费维护。如果 BiliKino 让你在电脑上刷 B 站的体验变爽了，欢迎点一颗 **Star ⭐** 或提交 Issue / PR 一起打磨！
