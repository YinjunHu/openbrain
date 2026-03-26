# 第二大脑 (OpenBrain)

AI 智能聊天助手，支持多模型竞技场对战与裁判评分。

## 环境要求

| 依赖                           | 版本   | 说明               |
| ------------------------------ | ------ | ------------------ |
| [Node.js](https://nodejs.org/) | v18+   | 运行时环境         |
| Chrome / Edge                  | 最新版 | 浏览器（自动打开） |

## 快速开始

### 1. 首次安装

双击 `install.bat`，自动完成依赖安装和项目构建。

或手动执行：

```bash
npm install
npm run build
```

### 2. 启动应用

双击 `start.bat`，会自动启动本地服务并打开 Chrome 窗口。

### 3. 配置 API Key

首次启动后，点击左下角 **⚙️ 设置** 按钮，配置你的 API 服务商和 Key。

配置会自动保存到项目根目录的 `providers.json` 文件中。

> **注意**：`providers.json` 包含你的 API Key，分享项目时请勿包含此文件。

## 项目结构

```
openbrain/
├── src/                  # 源代码
│   ├── components/       # React 组件
│   ├── context/          # 状态管理 (ChatContext)
│   ├── services/         # API 调用、设置等
│   └── server/           # 本地服务端 (API 代理)
├── public/               # 静态资源 (图标等)
├── data/                 # 对话数据存储 (自动生成)
├── providers.json        # API 配置 (含 Key, 自动生成, 勿分享)
├── openbrain.config.json # 应用配置 (数据目录等)
├── install.bat           # 首次安装脚本
├── start.bat             # 启动脚本
└── launcher.mjs          # 启动器
```

## 分享须知

分享给他人时，请**排除**以下文件/文件夹：

- `node_modules/` — 依赖包，对方运行 `install.bat` 自动安装
- `providers.json` — 包含你的 API Key
- `openbrain.config.json` — 包含你的本地数据目录路径
- `data/` — 你的对话记录
- `dist/` — 构建产物，对方运行 `install.bat` 自动生成

## 开发

```bash
npm run dev    # 启动开发服务器 (热更新)
npm run build  # 构建生产版本
```
