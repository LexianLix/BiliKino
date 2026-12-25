<div align="center">

<img src="docs/logo.svg" width="96" height="96" alt="BiliKino Logo" />

# BiliKino · 哔哩映社

**基于 Rust + Tauri v2 打造的原生 Windows 液态玻璃哔哩哔哩（B站）第三方桌面客户端**

*零广告 · 零推广 · 系统级亚克力透明玻璃 · 原生影院级播放体验*

[![Release](https://img.shields.io/github/v/release/LexianLix/BiliKino?style=flat-square&color=00aeec&label=最新版本)](https://github.com/LexianLix/BiliKino/releases/latest)
[![Platform](https://img.shields.io/badge/Platform-Windows%2010%20%2F%2011%20x64-0078d4?style=flat-square&logo=windows)](https://github.com/LexianLix/BiliKino/releases)
[![Tech](https://img.shields.io/badge/Built%20with-Rust%20%2B%20Tauri%20v2%20%2B%20React%2019-f74c00?style=flat-square&logo=rust)](https://tauri.app/)
[![License](https://img.shields.io/github/license/LexianLix/BiliKino?style=flat-square&color=34d399)](LICENSE)

[下载安装](#-下载与安装) · [核心亮点](#-核心特性) · [与官方端对比](#-为什么选择-bilikino) · [快捷键一览](#%EF%B8%8F-快捷键一览) · [本地构建](#-本地开发与构建)

</div>

---

## ✨ 项目简介

**BiliKino（哔哩映社）** 是一款专为 Windows 桌面用户设计的第三方哔哩哔哩客户端。  
我们厌倦了网页端层层叠叠的广告弹窗与臃肿布局，也不想忍受 Electron 套壳客户端动辄数百 MB 的内存开销——于是用 **Rust 后端引擎 + Tauri v2 + 原生 Windows 11 亚克力/云母透底材质**，重新做了一款真正像现代苹果液态玻璃（Liquid Glass）一样清透、克制、顺手的桌面看片工具。

> 无论你是 **下饭刷推荐、深度追番、听歌助眠、看赛事多屏直播、还是刷长视频学习做笔记**，BiliKino 都力求做到开箱即用、零打扰、丝滑流畅。

---

## 🎯 为什么选择 BiliKino

| 体验维度 | B站网页版 | B站官方 PC 客户端 | **BiliKino v1.0.0** |
| :--- | :---: | :---: | :---: |
| 界面纯净度（无广告 / 无推广 / 无活动浮窗） | ❌ | ❌ | ✅ 彻底纯净，支持专注模式 |
| 系统级透明材质（Windows 原生亚克力 / 云母） | ❌ | ❌ | ✅ 原生 DWM 透底 + 6 套一键换装 |
| 安装包体积 & 内存占用 | 依赖浏览器标签 | 偏重（Electron） | ✅ **单文件 ~18 MB**，按需拆包秒开 |
| 自动剔除 PCDN / MCDN 垃圾节点 | ❌ | ❌ | ✅ Rust 后端自动优选官方高速 CDN |
| 免费官方 AI 省流总结 + 章节空降 | 需手动展开 | 部分支持 | ✅ 零配置自动展示，点击要点直跳进度 |
| 突破 100% 音量增益（最高 300%） | ❌ | ❌ | ✅ WebAudio DSP 响度增益 + 防爆音限幅 |
| 把任意收藏夹变成全屏音乐播放器 | ❌ | ❌ | ✅ 专属液态玻璃音乐房（带滚动歌词） |
| 2–4 屏直播同看 + 悬停自动切音 | ❌ | ❌ | ✅ 内置多屏同看 + 纯净弹幕滤除礼物 |
| 多账号免扫码秒切 + 配置一键备份 | ❌ | ❌ | ✅ 本地多账号秒切 + JSON 备份恢复 |

---

## 🚀 核心特性

### 1. 苹果级液态玻璃视觉与 6 套一键换装
- **Windows 原生窗口透底**：调用 `window-vibrancy` 开启系统级 **Acrylic 亚克力实时磨砂** 与 **Mica Alt 云母材质**，桌面壁纸与底层光影自然穿透整个界面。
- **6 套可视化一键皮肤**：设置页点一下即刻切换 `冰川透明`、`云母通透`、`暗夜影院`、`晴空微光`、`樱落物语`，以及 **自定义图片 / MP4 动态循环壁纸**。
- **播放页流光溢彩（Ambient Glow）& 一键关灯**：实时采样视频画面边缘主色调投射柔和光晕；按 `L` 键或点击「关灯」即刻暗化四周专注观影。

### 2. 影院级播放与 B 站深度原生体验
- **满血画质 + 防 PCDN 优选 + 编码器自由切换**：原生支持 1080P60 / 4K / HDR DASH 流，Rust 后端自动绕开限速 PCDN/MCDN 节点，并支持手动切换 `自动 / H.264 / HEVC / AV1` 编码器；按 `I` 键查看 `Stats for Nerds` 实时码率与 CDN 节点信息。
- **120Hz 高性能防重叠弹幕引擎**：采用官方 Protobuf 分段弹幕解析 + Raw Deflate XML 双重兜底，内置同轨防追尾碰撞检测、重复弹幕聚合（`×N`）、防剧透盾、自定义屏蔽词、显示区域（`1/4 屏 / 半屏 / 3/4 屏 / 满屏`）以及 **鼠标悬停冻结弹幕一键复制/屏蔽**。
- **零配置免费官方 AI 省流总结**：无需填写任何 API Key，自动拉取 B 站官方 AI 结论与章节大纲，点击时间点直接空降。
- **300% 响度增益与声效 DSP**：内置 WebAudio `100%–300%` 音量放大（拯救录音声音极小的视频）与 `标准 / 夜间均衡 / 人声清晰` 声效模式，支持水平镜像、90° 旋转、A-B 复读、逐帧步进与自动跳过片头/SponsorBlock 广告段。
- **电影台词拼长图 & 外挂本地字幕 & 资源导出箱**：支持连续抓拍一键合成电影台词长图进剪贴板；支持直接将本地 `.srt / .vtt / .ass` 字幕文件拖入视频画面挂载；支持一键导出 **无水印高清原图封面、ASS 弹幕、SRT 字幕、AI 省流 Markdown 笔记** 与音视频下载。
- **完整评论互动**：支持热门/最新排序、**只看 UP 主**、**评论内时间戳（如 `03:25`）一键空降**、删除自己的评论、常用 B 站表情快捷插入，以及评论神图/表情包一键复制原图到剪贴板。

### 3. 普通人每天都会用的高感知效率神器
- **专属液态玻璃音乐房**：在片库任意收藏夹或待播队列点击 **「音乐房听歌」**，瞬间变身 Apple Music 风格全屏音乐播放器，自动拉取字幕作滚动歌词，支持随机/单曲循环、300% 音量、睡眠定时与系统托盘/媒体键控制。
- **下饭盲盒 + 点菜式待播队列**：首页一键点击 **「下饭盲盒」** 自动挑出 10–25 分钟优质高赞视频直接开播；刷首页时随手把想看的视频加入右上角 **待播队列**，吃着饭一口气连播看完。
- **摸鱼可拖拽半透明悬浮小窗**：播放页一键缩为应用内悬浮小窗，自由拖拽位置、切换 `S / M / L` 尺寸与 `100% / 55% / 35%` 半透明，边逛首页动态或摸鱼边看视频。
- **直播全分区 + 2–4 屏多屏同看**：9 大分区完整展示、关注主播真实直播画面封面、实时 WebSocket 弹幕、**纯净弹幕过滤礼物刷屏**、房间公告与净帧截图；支持同时打开 2–4 个直播间并开启 **鼠标悬停自动切音**。
- **完整 B 站内容生态**：首页分区频道、B 站实时热搜 Top 10、搜索时长/分区筛选、全宽双列动态流（支持发动态、点赞、转发、评论）、番剧周更时间表与多维索引筛选、UP 主空间站内搜投稿与合集连播、多 P / 追番精确分集进度续播、云端观看历史真搜索与单条删除。
- **`Ctrl+K` 全局命令面板 & 多账号秒切**：任意页面按 `Ctrl+K` 搜视频、切页面、切主题、开盲盒/音乐房/多屏；本地保存多个 B 站账号一键秒切，支持 JSON 配置备份与恢复。

---

## 📦 下载与安装

前往 [**Releases 页面**](https://github.com/LexianLix/BiliKino/releases/latest) 下载适合你的版本（支持 Windows 10 / Windows 11 64 位，系统自带 WebView2 运行时即可开箱使用）：

1. **安装版（推荐）**：下载 `BiliKino_1.0.0_x64-setup.exe`，双击一键安装，自动创建桌面快捷方式与开始菜单入口。
2. **绿色便携版**：下载 `BiliKino-v1.0.0-windows-x64-portable.zip`，解压后直接运行 `bilikino.exe`，不写注册表。

### SHA256 完整性校验（可选）

每个正式版本均附带 `SHA256SUMS.txt`，可在 PowerShell 中核对文件哈希值：

```powershell
Get-FileHash .\BiliKino-v1.0.0-windows-x64-portable.zip -Algorithm SHA256
```

> **隐私与安全说明**：扫码登录产生的 Cookie 与本地设置仅加密/持久化存储在你本机 `%APPDATA%\BiliKino\state.json`，应用直连 B 站官方接口，**绝不经过任何第三方中转服务器**，且导出配置备份时自动剔除所有登录 Cookie。

---

## ⌨️ 快捷键一览

| 快捷键 | 功能说明 |
| :--- | :--- |
| `Ctrl + K` | 呼出全局液态玻璃命令面板 |
| `Space` | 播放 / 暂停（视频与直播通用） |
| `←` / `→` | 快退 / 快进 5 秒（长按 `→` 触发 2.5× 临时倍速快进） |
| `↑` / `↓` | 增大 / 减小音量 |
| `F` / 双击画面 | 切换原生全屏播放 |
| `W` | 切换无边宽屏影院模式 |
| `L` | 播放页一键关灯 / 开灯 |
| `D` | 开启 / 关闭弹幕 |
| `M` | 静音 / 取消静音 |
| `N` | 跳至下一个弹幕高能峰 |
| `I` | 显示 / 隐藏 `Stats for Nerds` 实时码流与 CDN 信息 |
| `B` | 记录当前时间点视频书签 |
| `S` / `Shift + S` | 净帧截图到剪贴板 / 生成带台词剧照卡 |
| `,` / `.` | 逐帧后退 / 前进 1 帧 |
| `[` / `]` | 设置或清除 A-B 区间复读 |
| 鼠标侧键（后退） | 返回上一视图 |
| 鼠标中键点击卡片 | 快速加入云端稍后再看 |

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
