<p align="center">
  <img src="icon.png" width="112" alt="墨攻应用图标" />
</p>

<h1 align="center">墨攻 · MOGONG</h1>

<p align="center">
  新中式水墨国风 · 小学英语 Boss 讨伐默写桌面游戏（Windows & macOS）
  <br />
  基于 <a href="https://nsh.dev/docs/">NSH</a>（TSX + 原生窗口 + Canvas 2D）打造 · 内置天津小学英语（人教精通版）三至六年级全八册词库
</p>

## 核心特色

- **纯实体键盘默写讨伐（零屏幕键盘 / 零打字机指标）**：看中文释义直接盲打英文单词，拼对即锻造古玉宣石 3D 字母飞袭妖兽；无 WPM、无键位图、无屏幕虚拟键盘干扰，专注默写记忆本身。
- **新中式水墨国风美学**：宣纸（`#F5EFE3`）+ 松烟墨（`#1E1A17`）+ 朱砂印（`#B8261E`）+ 泥金（`#A67C2E`）四色线装古籍界面，搭配远山淡墨水墨战场、飞白泼墨法阵与金缮碎裂 3D 字母。
- **天津小学英语全覆盖（8 册 · 48 单元 · 818 词）**：完整收录人教精通版三年级上/下至六年级上/下全部核心单元词汇，每词均附中文释义、国际音标与记忆提示，并支持 `.txt` / `.csv` / `.tsv` / `.json` 拖拽或粘贴导入自定义单元。
- **10 大元素妖兽 Boss × 4 态序列帧动画**：赤焰炎龙、霜晶冰狼、雷霆机甲狮、幽影毒藤妖、星穹水晶傀儡、沙暴金甲蝎、深海渊鲲兽、暗夜翼蝠王、熔核岩石巨人、幻光九尾狐，均具备 `idle` / `attack` / `hit` / `death` 四态预烘焙透明 RGBA 精灵图，与各自元素水墨舞台无缝融合。
- **RPG 技能、连击狂草与错词衰减记忆**：内置 `1 冰封护盾`、`2 雷笔启字`、`3 炎墨焚天` 三大墨气技能与 `TAB 跟打强化`；错词自动收录「错词墨卷」，需连续干净默写 2 次方可攻克，并支持一键发起「错词复仇战」。
- **低配 60 FPS 流畅运行**：静态导入资产按需懒加载，战斗仅解码当前 Boss 精灵图，图鉴与主页关卡采用 `160×160` 轻量头像；实测普通笔记本稳定 60 FPS，零掉帧。
- **跨平台桌面原生体验（Windows & macOS）**：Windows 无边框一体标题栏 + 缩放边缘；macOS 适配原生红黄绿交通灯间距、原生系统字体栈（`PingFang SC` / `SF Pro Display` / `SF Mono`）、IME `Ctrl+Space` 修饰键保护与 Universal 通用架构打包。

## 内置教材词库（人教精通版 · 天津小学）

| 册次 | 单元数 | 词数 | 说明 |
| --- | :---: | :---: | --- |
| 三年级上册 (`jt-g3-up`) | 6 | 99 | 2024 新版 Unit 1–6 |
| 三年级下册 (`jt-g3-down`) | 6 | 99 | 2025 新版 Unit 1–6 |
| 四年级上册 (`jt-g4-up`) | 6 | 117 | 2025 新版 Unit 1–6（默认关卡） |
| 四年级下册 (`jt-g4-down`) | 6 | 105 | 2025 新版 Unit 1–6 |
| 五年级上册 (`jt-g5-up`) | 6 | 100 | 新课标版 Unit 1–6 |
| 五年级下册 (`jt-g5-down`) | 6 | 98 | 单元核心词汇 Unit 1–6 |
| 六年级上册 (`jt-g6-up`) | 6 | 99 | 新课标版 Unit 1–6 |
| 六年级下册 (`jt-g6-down`) | 6 | 101 | 含小升初总复习 Unit 1–6 |

> 每册 6 个单元分别由 6 只不同的元素 Boss 镇守，全部 10 只妖兽均衡分布于 48 个单元中。

## 战斗操控与技能

| 按键 | 功能 |
| --- | --- |
| `A–Z` / `空格` / `'` / `-` / `.` | 实体键盘输入字母与短语符号，锻造 3D 字母攻击妖兽 |
| `Backspace` | 删除上一个已输入字母 |
| `1` | **冰封护盾**（消耗 2 墨气）：冰冻妖兽蓄力条 8 秒并回复 1 颗心血 |
| `2` | **雷笔启字**（消耗 1 墨气，无惩罚提示下一字母；墨气不足时为常规提示） |
| `3` | **炎墨焚天**（消耗 3 墨气）：瞬间完成当前词并发动双倍暴击斩击 |
| `Tab` | **查看答案**：进入跟打强化模式并朗读当前词 |
| `Esc` | 返回主页 / 退出当前战局 |

## 快速开始与构建

### 环境要求

- 安装 [NSH CLI](https://nsh.dev/docs/)（开发与打包均使用 `nsh`，支持 Windows 10/11 与 macOS 14+）。

### 常用命令

```bash
nsh run                              # 启动本地桌面窗口（热重载开发）
nsh check                            # TypeScript 严格类型检查
nsh test                             # 运行自动化测试（含 Windows & macOS 平台测试）
nsh build                            # 编译 JS 与 QuickJS 字节码到 .nsh/out
nsh package --target windows         # 打包 Windows .exe / .zip / Inno Setup 安装包
nsh package --target macos --arch universal --sign -  # 打包 macOS 通用 .app（Apple Silicon + Intel）
```

> **macOS 首次打开说明**：GitHub Actions 发布的 macOS 通用包采用 ad-hoc 签名，首次打开请在 Finder 中右键点击 `墨攻.app` → 打开，或在终端执行：
> ```bash
> xattr -dr com.apple.quarantine 墨攻.app
> ```

### GitHub Actions 自动打包（Windows & macOS）

仓库已内置 `.github/workflows/release.yml`（双端打包发布）与 `.github/workflows/ci.yml`（Push/PR 双端校验），推送到 GitHub 后可任选两种方式一键出包：

```bash
# 方式 1：推送版本标签，自动打包 Windows (.exe + .zip) & macOS Universal (.zip) 并发布到 GitHub Releases
git tag v1.0.0 && git push origin v1.0.0
```

- **方式 2（手动试跑）**：在 GitHub 仓库页面打开 **Actions → Release (Windows & macOS) → Run workflow**，点击运行即可下载双端构建产物（勾选 `publish_release` 可同步发布到 Releases）。

## 目录结构

```text
.
├── App.tsx                     # NSH 桌面应用入口（窗口、路由、拖拽导入、状态同步）
├── App.test.tsx                # 自动化测试套件（含 Windows & macOS 平台与布局验证）
├── nsh.json                    # NSH 应用配置（Windows / macOS 窗口与包元数据）
├── icon.png                    # 1024×1024 水墨朱砂印应用图标
├── .github/workflows/
│   └── release.yml             # Windows + macOS Universal 自动构建与 Release 工作流
├── src/
│   ├── types.ts                # 词库、妖兽精灵图、战斗状态与玩家档案共享类型
│   ├── assets/
│   │   ├── letters/            # 离线烘焙古玉宣石 & 鎏金 3D 字母/裂片/碎块图集
│   │   └── monsters/           # 10 大妖兽 4 态 RGBA 精灵图、轻量头像与 sheets.ts
│   ├── audio/
│   │   ├── sfx.ts              # 20 组程序化合成 16-bit WAV 战斗音效
│   │   └── tts.ts              # 非阻塞在线英语单词朗读（离线静默降级）
│   ├── data/
│   │   ├── monsters.ts         # 10 大妖兽档案、水墨舞台配色与生成提示词
│   │   ├── parser.ts           # TXT / CSV / TSV / JSON 自定义词库解析器
│   │   ├── storage.ts          # NSH 持久化存储（等级/阅历/墨玉/图鉴/错词衰减）
│   │   └── vocab/              # 天津小学人教精通版 3–6 年级上下册 8 册词库
│   ├── game/
│   │   ├── battleEngine.ts     # 水墨默写战斗引擎、墨溅/斩弧特效与物理打击感
│   │   ├── monsterRenderer.ts  # 4 态精灵图无缝融合渲染器、远山淡墨背景与圆印头像
│   │   └── glyphs.ts           # 3D 字母与金缮裂片渲染器
│   └── ui/                     # 线装古籍主页、水墨战斗 HUD、结算卷轴与各弹窗
└── tools/
    ├── bake_letters.py         # 3D 古玉宣石 & 鎏金字母离线烘焙脚本
    ├── make_icon.py            # 水墨朱砂印 1024×1024 图标生成脚本
    └── monsters/               # 妖兽图像/视频生成与 RGBA 精灵图烘焙管线
```

## 开源协议

[MIT License](LICENSE)
